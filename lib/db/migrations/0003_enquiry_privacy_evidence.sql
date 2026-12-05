-- YCN-FULL-V1-ENQUIRY-01A: Additive enquiry & privacy-evidence schema migration
-- Preserves existing leads rows without rewriting historical messages or fabricating consent.
-- Schema-first deployment requirement: apply additive columns/tables BEFORE deploying runtime code
-- (including lib/db/recovery.ts) that selects new leads columns.
-- Do not execute against any live database without separate Owner authorization.

ALTER TABLE leads ADD COLUMN IF NOT EXISTS what_happens_today TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS what_to_change TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_meaningful_contact_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS privacy_notice_versions (
  notice_version_id TEXT PRIMARY KEY,
  notice_type TEXT NOT NULL CHECK (notice_type IN ('enquiry', 'product_updates', 'bundled')),
  locale TEXT NOT NULL DEFAULT 'en-IN',
  jurisdiction_scope TEXT NOT NULL DEFAULT 'IN',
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

-- Durable receipt identity: permanently links original and alias idempotency keys
-- to their accepted lead without coupling retry identity to expiring semantic claims.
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

-- Finite semantic duplicate-window coordination state (ten-minute default window).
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
