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

-- GUIDED-CHAT-01-A. Run after 0005. No notice seed or data backfill.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;
LOCK TABLE public.leads, public.lead_consent_events IN ACCESS EXCLUSIVE MODE;

-- Compare parsed definitions on this Postgres version (including on reapply).
CREATE TEMP TABLE chat_lead_contract (
  enquiry_kind text, name text, message text, email text, business_type text,
  note text, notification_status text,
  phone text, chat_reply_method text, chat_step text, chat_revision smallint,
  chat_namespace text, chat_notice_id text, chat_completed_at timestamptz,
  chat_token_hash text, chat_token_expires_at timestamptz,
  chat_completion_status text, chat_completion_attempted_at timestamptz,
  CONSTRAINT old_kind CHECK (enquiry_kind IN ('contact','brief','legacy')),
  CONSTRAINT leads_enquiry_kind_check CHECK (enquiry_kind IN ('contact','brief','legacy','chat')),
  CONSTRAINT leads_chat_fields_check CHECK ((
    CASE WHEN enquiry_kind <> 'chat' THEN
      email IS NOT NULL AND num_nonnulls(phone, chat_reply_method, chat_step,
        chat_revision, chat_namespace, chat_notice_id, chat_completed_at,
        chat_token_hash, chat_token_expires_at, chat_completion_status,
        chat_completion_attempted_at) = 0
    ELSE
      phone ~ '^\+91[6-9][0-9]{9}$'
      AND char_length(btrim(name)) BETWEEN 2 AND 100 AND name ~ '[^[:space:]]'
      AND char_length(message) BETWEEN 1 AND 1000 AND message ~ '[^[:space:]]'
      AND chat_namespace ~ '[^[:space:]]' AND chat_notice_id ~ '[^[:space:]]'
      AND (email IS NULL OR (char_length(email) <= 254 AND
        email ~ '^[^@[:space:]]+@[^@[:space:].]+(\.[^@[:space:].]+)+$'))
      AND (business_type IS NULL OR (char_length(business_type) >= 1 AND char_length(business_type) <= 160
        AND business_type ~ '[^[:space:]]'))
      AND (note IS NULL OR (char_length(note) >= 1 AND char_length(note) <= 1000 AND note ~ '[^[:space:]]'))
      AND ((chat_token_hash IS NULL AND chat_token_expires_at IS NULL)
        OR (chat_token_hash ~ '^[0-9a-f]{64}$' AND isfinite(chat_token_expires_at)))
      AND notification_status IN ('pending','sending','sent','failed','unknown','skipped')
    END
  ) IS TRUE),
  -- IS TRUE rejects SQL UNKNOWN, including missing required values.
  CONSTRAINT leads_chat_progress_check CHECK (enquiry_kind <> 'chat' OR (
    (business_type IS NULL) = (chat_step = 'business')
    AND CASE chat_step
      WHEN 'business' THEN chat_revision = 0 AND chat_reply_method IS NULL AND email IS NULL
      WHEN 'method' THEN chat_revision = 1 AND chat_reply_method IS NULL AND email IS NULL
      WHEN 'email' THEN chat_revision = 2 AND chat_reply_method = 'email' AND email IS NULL
      WHEN 'more' THEN
        (chat_revision = 2 AND chat_reply_method IN ('phone','whatsapp') AND email IS NULL)
        OR (chat_revision = 3 AND chat_reply_method = 'email' AND email IS NOT NULL)
      WHEN 'complete' THEN
        (chat_revision = 3 AND chat_reply_method IN ('phone','whatsapp') AND email IS NULL)
        OR (chat_revision = 4 AND chat_reply_method = 'email' AND email IS NOT NULL)
      ELSE false
    END
    AND CASE WHEN chat_step = 'complete' THEN
      isfinite(chat_completed_at) AND
      CASE chat_completion_status
        WHEN 'pending' THEN chat_completion_attempted_at IS NULL
        WHEN 'skipped' THEN true
        ELSE chat_completion_status IN ('sending','sent','failed','unknown') AND isfinite(chat_completion_attempted_at)
      END
    ELSE num_nonnulls(note,chat_completed_at,chat_completion_status,chat_completion_attempted_at) = 0 END
  ) IS TRUE)
) ON COMMIT DROP;

CREATE TEMP TABLE chat_event_contract (
  outreach_channel text, purpose_code text, source_channel text,
  CONSTRAINT old_channel CHECK (outreach_channel IS NULL OR outreach_channel IN ('email')),
  CONSTRAINT lead_consent_events_outreach_channel_check CHECK (
    outreach_channel IS NULL OR outreach_channel IN ('email','phone','whatsapp')),
  CONSTRAINT chat_outreach_scope_check CHECK (
    outreach_channel IS NULL OR outreach_channel = 'email'
    OR (source_channel = 'chat' AND purpose_code = 'enquiry_processing'))
) ON COMMIT DROP;

DO $migration$
DECLARE
  item record;
  actual text;
  prior text;
  reapply boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.privacy_notice_versions'::regclass
    AND attname='environment_scope' AND attnotnull AND NOT attisdropped)
    OR (SELECT count(*) FROM pg_constraint WHERE conrelid='public.leads'::regclass
      AND conname IN ('leads_contact_required_check','leads_brief_required_check',
        'leads_field_lengths_check','leads_arrays_cardinality_check') AND convalidated) <> 4
    OR to_regclass('public.lead_submission_receipts') IS NULL
    OR to_regclass('public.lead_submission_claims') IS NULL THEN
    RAISE EXCEPTION 'Missing 0003-0005 prerequisites';
  END IF;

  SELECT NOT attnotnull INTO STRICT reapply FROM pg_attribute
    WHERE attrelid='public.leads'::regclass AND attname='email' AND NOT attisdropped;
  FOR item IN
    SELECT a.attname, a.atttypid, a.atttypmod,
      CASE WHEN a.attrelid='pg_temp.chat_lead_contract'::regclass
        THEN 'public.leads'::regclass ELSE 'public.lead_consent_events'::regclass END AS rel
    FROM pg_attribute a WHERE a.attrelid IN ('pg_temp.chat_lead_contract'::regclass,
      'pg_temp.chat_event_contract'::regclass) AND a.attnum > 0
  LOOP
    IF NOT reapply AND (item.attname='phone' OR left(item.attname,5)='chat_') THEN
      -- A pre-existing partial migration must be investigated, never adopted.
      EXECUTE format('ALTER TABLE %s ADD COLUMN %I %s',item.rel,item.attname,
        format_type(item.atttypid,item.atttypmod));
    ELSIF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=item.rel
        AND attname=item.attname AND atttypid=item.atttypid AND atttypmod=item.atttypmod
        AND NOT attisdropped AND (NOT (attname='phone' OR left(attname,5)='chat_')
          OR (NOT attnotnull AND NOT atthasdef))) THEN
      RAISE EXCEPTION 'Unexpected definition for %', item.attname;
    END IF;
  END LOOP;

  FOR item IN
    SELECT conname, pg_get_constraintdef(oid) AS def,
      CASE WHEN conrelid='pg_temp.chat_lead_contract'::regclass THEN 'public.leads'::regclass
        ELSE 'public.lead_consent_events'::regclass END AS rel
    FROM pg_constraint WHERE conrelid IN ('pg_temp.chat_lead_contract'::regclass,
      'pg_temp.chat_event_contract'::regclass) AND contype='c' AND conname NOT IN ('old_kind','old_channel')
  LOOP
    SELECT pg_get_constraintdef(oid) INTO actual FROM pg_constraint
      WHERE conrelid=item.rel AND conname=item.conname AND convalidated;
    IF reapply THEN
      IF actual IS DISTINCT FROM item.def THEN
        RAISE EXCEPTION 'Unexpected 0006 constraint %', item.conname;
      END IF;
      CONTINUE;
    END IF;
    IF item.conname IN ('leads_enquiry_kind_check','lead_consent_events_outreach_channel_check') THEN
      SELECT pg_get_constraintdef(oid) INTO STRICT prior FROM pg_constraint
        WHERE conrelid IN ('pg_temp.chat_lead_contract'::regclass,'pg_temp.chat_event_contract'::regclass)
          AND conname=CASE WHEN item.conname='leads_enquiry_kind_check' THEN 'old_kind' ELSE 'old_channel' END;
      IF actual IS DISTINCT FROM prior THEN
        RAISE EXCEPTION 'Unexpected prior constraint %', item.conname;
      END IF;
    END IF;
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT chat_replacement %s NOT VALID',item.rel,item.def);
    EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT chat_replacement',item.rel);
    IF prior IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.rel,item.conname);
      prior := NULL;
    END IF;
    EXECUTE format('ALTER TABLE %s RENAME CONSTRAINT chat_replacement TO %I',item.rel,item.conname);
  END LOOP;

  IF NOT reapply THEN
    ALTER TABLE public.leads ADD CONSTRAINT leads_chat_notice_fk FOREIGN KEY (chat_notice_id)
      REFERENCES public.privacy_notice_versions(notice_version_id) ON DELETE RESTRICT;
    CREATE INDEX idx_leads_chat_phone ON public.leads(phone) WHERE enquiry_kind='chat';
    CREATE UNIQUE INDEX idx_leads_chat_token ON public.leads(chat_namespace,chat_token_hash)
      WHERE chat_token_hash IS NOT NULL;
    ALTER TABLE public.leads ALTER COLUMN email DROP NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.leads'::regclass
      AND conname='leads_chat_notice_fk' AND convalidated AND confdeltype='r'
      AND confrelid='public.privacy_notice_versions'::regclass
      AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=conrelid AND attname='chat_notice_id')]
      AND confkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid=confrelid AND attname='notice_version_id')])
    OR NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid='public.idx_leads_chat_token'::regclass
      AND indrelid='public.leads'::regclass AND indisunique AND indisvalid AND indnatts=2
      AND pg_get_indexdef(indexrelid,1,true)='chat_namespace'
      AND pg_get_indexdef(indexrelid,2,true)='chat_token_hash'
      AND pg_get_expr(indpred,indrelid)='(chat_token_hash IS NOT NULL)')
    OR NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid='public.idx_leads_chat_phone'::regclass
      AND indrelid='public.leads'::regclass AND NOT indisunique AND indisvalid AND indnatts=1
      AND pg_get_indexdef(indexrelid,1,true)='phone'
      AND pg_get_expr(indpred,indrelid)='(enquiry_kind = ''chat''::text)') THEN
    RAISE EXCEPTION 'Unexpected 0006 foreign key or index';
  END IF;
END $migration$;
COMMIT;
