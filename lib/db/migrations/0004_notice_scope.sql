-- Migration 0004: Environment scope for privacy_notice_versions (YCN-FULL-V1-ENQUIRY-01B)
-- Isolates non-production draft notices (v1) from production notice verification.
-- Fail-closed: only explicit 'production' scope rows can satisfy production acceptance.

ALTER TABLE privacy_notice_versions
  ADD COLUMN IF NOT EXISTS environment_scope TEXT NOT NULL DEFAULT 'nonproduction';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'privacy_notice_versions_environment_scope_check'
  ) THEN
    ALTER TABLE privacy_notice_versions
      ADD CONSTRAINT privacy_notice_versions_environment_scope_check
      CHECK (environment_scope IN ('nonproduction', 'production'));
  END IF;
END $$;
