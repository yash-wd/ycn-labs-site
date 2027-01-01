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
