-- Migration 0005: Two-forms schema (Quick Contact + Project Brief) (YCN-FULL-V1-M14-FORMS-01)
-- Safe for both empty databases and existing databases containing pre-0005 rows (#5 C1).
-- Single transaction with IF NOT EXISTS guards, 'legacy' backfill, NOT VALID -> VALIDATE CHECKs.

BEGIN;

-- 1. Relax NOT NULL on legacy columns no longer written by contact/brief forms
ALTER TABLE leads ALTER COLUMN project_type DROP NOT NULL;
ALTER TABLE leads ALTER COLUMN message DROP NOT NULL;

-- 2. Add enquiry_kind (backfill existing rows as 'legacy', then drop default so app must set 'contact' or 'brief')
ALTER TABLE leads ADD COLUMN IF NOT EXISTS enquiry_kind TEXT NOT NULL DEFAULT 'legacy';
UPDATE leads SET enquiry_kind = 'legacy' WHERE enquiry_kind IS NULL;
ALTER TABLE leads ALTER COLUMN enquiry_kind DROP DEFAULT;

-- 3. Add structured fields for contact & brief forms (message & timeline already exist on leads)
ALTER TABLE leads ADD COLUMN IF NOT EXISTS topic TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS business_type TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS service TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS goals TEXT[];
ALTER TABLE leads ADD COLUMN IF NOT EXISTS features TEXT[];
ALTER TABLE leads ADD COLUMN IF NOT EXISTS pages TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS content_readiness TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS budget_range TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS note TEXT;

-- 4. Constraints added NOT VALID first, then validated (#5 C1, C4)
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

COMMIT;
