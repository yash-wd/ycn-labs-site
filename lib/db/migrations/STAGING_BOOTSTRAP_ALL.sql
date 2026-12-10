-- YCN Labs — Staging & Production Bootstrap All-In-One Schema
-- Purpose: Complete, idempotent SQL script to bootstrap the database on Neon/PostgreSQL
-- Covers: Baseline tables, Migration 0001 (Phase 7 Hardening), Migration 0002 (Phase 12 Idempotency), Migration 0003 (Enquiry Privacy Evidence)
-- Scope: bootstrap of an EMPTY database only. Contains data-shaping statements from migration 0001 (UPDATE lead_id backfill, SET NOT NULL); do not run against a database that already holds leads.

-- ============================================================================
-- 1. Table: leads (Baseline + 0001 + 0002 + 0003)
-- ============================================================================
CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  lead_id TEXT NOT NULL,
  idempotency_key TEXT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  company TEXT,
  project_type TEXT,
  budget TEXT,
  timeline TEXT,
  preferred_contact_method TEXT,
  what_happens_today TEXT,
  what_to_change TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'accepted',
  notification_status TEXT NOT NULL DEFAULT 'pending',
  notification_attempts INTEGER NOT NULL DEFAULT 0,
  last_notification_error TEXT,
  last_notification_attempt_at TIMESTAMP,
  notified_at TIMESTAMP,
  last_meaningful_contact_at TIMESTAMPTZ,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Defensive additive alterations in case the table existed in a pre-hardened state:
ALTER TABLE leads ADD COLUMN IF NOT EXISTS lead_id TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS preferred_contact_method TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS what_happens_today TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS what_to_change TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'accepted';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS notification_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE leads ADD COLUMN IF NOT EXISTS notification_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_notification_error TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_notification_attempt_at TIMESTAMP;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS notified_at TIMESTAMP;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_meaningful_contact_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();

-- Backfill lead_id if legacy rows exist with null lead_id
UPDATE leads SET lead_id = 'legacy_' || id::text WHERE lead_id IS NULL;
ALTER TABLE leads ALTER COLUMN lead_id SET NOT NULL;

-- Indexes for performance, deduplication, and operational recovery
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_lead_id ON leads(lead_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_idempotency_key ON leads(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_leads_notification_status ON leads(notification_status);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);

-- ============================================================================
-- 2. Table: newsletter_signups (Baseline schema)
-- ============================================================================
CREATE TABLE IF NOT EXISTS newsletter_signups (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_signups_email ON newsletter_signups(email);

-- ============================================================================
-- 3. Table: privacy_notice_versions (Migration 0003 — Immutable notice archive)
-- ============================================================================
CREATE TABLE IF NOT EXISTS privacy_notice_versions (
  notice_version_id TEXT PRIMARY KEY,
  notice_type TEXT NOT NULL CHECK (notice_type IN ('enquiry', 'product_updates', 'bundled')),
  locale TEXT NOT NULL DEFAULT 'en-IN',
  jurisdiction_scope TEXT NOT NULL DEFAULT 'IN',
  environment_scope TEXT NOT NULL DEFAULT 'nonproduction' CHECK (environment_scope IN ('nonproduction', 'production')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reviewed', 'published_immutable', 'superseded')),
  default_enquiry_basis_code TEXT NOT NULL CHECK (default_enquiry_basis_code IN ('voluntary_provision', 'consent')),
  covers_enquiry_processing BOOLEAN NOT NULL DEFAULT FALSE,
  covers_product_updates_email BOOLEAN NOT NULL DEFAULT FALSE,
  content_snapshot TEXT NOT NULL CHECK (length(trim(content_snapshot)) > 0),
  content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  document_url TEXT,
  published_at TIMESTAMPTZ,
  effective_at TIMESTAMPTZ,
  superseded_at TIMESTAMPTZ,
  owner_approved_by TEXT,
  owner_approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (notice_type = 'enquiry' AND covers_enquiry_processing = TRUE AND covers_product_updates_email = FALSE)
    OR (notice_type = 'product_updates' AND covers_product_updates_email = TRUE)
    OR (notice_type = 'bundled' AND (covers_enquiry_processing = TRUE OR covers_product_updates_email = TRUE))
  )
);

-- ============================================================================
-- 4. Table: lead_consent_events (Migration 0003 — Append-only evidence log)
-- ============================================================================
CREATE TABLE IF NOT EXISTS lead_consent_events (
  event_id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(lead_id) ON DELETE RESTRICT,
  purpose_code TEXT NOT NULL CHECK (purpose_code IN ('enquiry_processing', 'product_updates')),
  event_action TEXT NOT NULL CHECK (event_action IN ('notice_presented', 'processing_recorded', 'granted', 'declined', 'withdrawn')),
  processing_basis_code TEXT NOT NULL CHECK (processing_basis_code IN ('voluntary_provision', 'consent')),
  notice_version_id TEXT NOT NULL REFERENCES privacy_notice_versions(notice_version_id) ON DELETE RESTRICT,
  outreach_channel TEXT CHECK (outreach_channel IS NULL OR outreach_channel IN ('email')),
  occurred_at TIMESTAMPTZ NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source_channel TEXT NOT NULL CHECK (length(trim(source_channel)) > 0),
  form_revision TEXT NOT NULL CHECK (length(trim(form_revision)) > 0),
  evidence_metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_lead_consent_events_lead_id
  ON lead_consent_events(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_consent_events_lead_purpose_captured
  ON lead_consent_events(lead_id, purpose_code, captured_at);
CREATE INDEX IF NOT EXISTS idx_lead_consent_events_notice_version
  ON lead_consent_events(notice_version_id);

-- ============================================================================
-- 5. Table: lead_submission_receipts (Migration 0003 — Durable receipt identity)
-- ============================================================================
CREATE TABLE IF NOT EXISTS lead_submission_receipts (
  id SERIAL PRIMARY KEY,
  idempotency_key TEXT NOT NULL,
  environment_namespace TEXT NOT NULL,
  lead_id TEXT NOT NULL REFERENCES leads(lead_id) ON DELETE RESTRICT,
  payload_digest TEXT NOT NULL,
  enquiry_notice_version_id TEXT NOT NULL REFERENCES privacy_notice_versions(notice_version_id) ON DELETE RESTRICT,
  product_updates_notice_version_id TEXT REFERENCES privacy_notice_versions(notice_version_id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_submission_receipts_idempotency_key
  ON lead_submission_receipts(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_lead_submission_receipts_lead_id
  ON lead_submission_receipts(lead_id);

-- ============================================================================
-- 6. Table: lead_submission_claims (Migration 0003 — Semantic window claims)
-- ============================================================================
CREATE TABLE IF NOT EXISTS lead_submission_claims (
  id SERIAL PRIMARY KEY,
  environment_namespace TEXT NOT NULL,
  fingerprint_hmac TEXT NOT NULL,
  lead_id TEXT NOT NULL REFERENCES leads(lead_id) ON DELETE RESTRICT,
  notice_version_id TEXT NOT NULL REFERENCES privacy_notice_versions(notice_version_id) ON DELETE RESTRICT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_submission_claims_env_fp
  ON lead_submission_claims(environment_namespace, fingerprint_hmac);
CREATE INDEX IF NOT EXISTS idx_lead_submission_claims_expires_at
  ON lead_submission_claims(expires_at);

-- ============================================================================
-- 7. Migration 0005: Two-forms schema (Quick Contact + Project Brief)
-- ============================================================================
ALTER TABLE leads ALTER COLUMN project_type DROP NOT NULL;
ALTER TABLE leads ALTER COLUMN message DROP NOT NULL;

ALTER TABLE leads ADD COLUMN IF NOT EXISTS enquiry_kind TEXT NOT NULL DEFAULT 'legacy';
UPDATE leads SET enquiry_kind = 'legacy' WHERE enquiry_kind IS NULL;
ALTER TABLE leads ALTER COLUMN enquiry_kind DROP DEFAULT;

ALTER TABLE leads ADD COLUMN IF NOT EXISTS topic TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS business_type TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS service TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS goals TEXT[];
ALTER TABLE leads ADD COLUMN IF NOT EXISTS features TEXT[];
ALTER TABLE leads ADD COLUMN IF NOT EXISTS pages TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS content_readiness TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS budget_range TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_enquiry_kind_check') THEN
    ALTER TABLE leads
      ADD CONSTRAINT leads_enquiry_kind_check
      CHECK (enquiry_kind IN ('contact', 'brief', 'legacy')) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_contact_required_check') THEN
    ALTER TABLE leads
      ADD CONSTRAINT leads_contact_required_check
      CHECK (
        enquiry_kind <> 'contact'
        OR (
          topic IS NOT NULL AND char_length(trim(topic)) > 0
          AND message IS NOT NULL AND char_length(trim(message)) BETWEEN 10 AND 1000
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_brief_required_check') THEN
    ALTER TABLE leads
      ADD CONSTRAINT leads_brief_required_check
      CHECK (
        enquiry_kind <> 'brief'
        OR (
          business_type IS NOT NULL AND char_length(trim(business_type)) > 0
          AND service IS NOT NULL AND char_length(trim(service)) > 0
          AND pages IS NOT NULL AND char_length(trim(pages)) > 0
          AND content_readiness IS NOT NULL AND char_length(trim(content_readiness)) > 0
          AND budget_range IS NOT NULL AND char_length(trim(budget_range)) > 0
          AND timeline IS NOT NULL AND char_length(trim(timeline)) > 0
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_field_lengths_check') THEN
    ALTER TABLE leads
      ADD CONSTRAINT leads_field_lengths_check
      CHECK (
        char_length(name) <= 100
        AND char_length(email) <= 254
        AND (note IS NULL OR char_length(note) <= 1000)
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_arrays_cardinality_check') THEN
    ALTER TABLE leads
      ADD CONSTRAINT leads_arrays_cardinality_check
      CHECK (
        (goals IS NULL OR cardinality(goals) <= 7)
        AND (features IS NULL OR cardinality(features) <= 8)
      ) NOT VALID;
  END IF;
END $$;

ALTER TABLE leads VALIDATE CONSTRAINT leads_enquiry_kind_check;
ALTER TABLE leads VALIDATE CONSTRAINT leads_contact_required_check;
ALTER TABLE leads VALIDATE CONSTRAINT leads_brief_required_check;
ALTER TABLE leads VALIDATE CONSTRAINT leads_field_lengths_check;
ALTER TABLE leads VALIDATE CONSTRAINT leads_arrays_cardinality_check;
