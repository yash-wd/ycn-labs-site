# YCN Labs — Enquiry Deletion & Schema Scope Runbook

**Document ID:** `docs/RUNBOOK_ENQUIRY_DELETION.md`  
**Owner Approval / Authority:** `YCN-FULL-V1-M13-CODE-01` (8 Dec 2026)  
**Scope:** Complete removal of enquiry records (`leads` and `ON DELETE RESTRICT` child evidence rows) and read-only pre-flight checks on `privacy_notice_versions.environment_scope`.

---

## 1. Mandatory Backup Rule Before Any Deletion

**NEVER run a deletion command against staging or production without a fresh verified backup check.**

Before confirming any deletion (`--confirm=<db-host>`):
1. Check in the database provider dashboard (Neon) that automatic backups / point-in-time recovery are active and a current restore point exists.
2. Note for data-subject communications and M13 records: Deleted rows remain in Neon point-in-time backups until the restore window expires: [window to be filled at M13 from the Neon dashboard].
3. Confirm you are targeting the intended database host (`Target database host: ...` printed by the script matches the database you intend to modify).
4. Always run a **dry run** first (omitting `--confirm=...`) and verify row counts before deleting.

---

## 2. Single Data-Subject Deletion Request (Active Procedure)

When a visitor requests deletion of their enquiry via `privacy@ycnlabs.com` (verified from the email address used in the enquiry):

1. **Locate the `lead_id`** in your operator records (Zoho lead notification email subject `[lead_...]` or authorized database lookup).
2. **Verify `privacy_notice_versions` scope check (optional read-only sanity check):**
   ```bash
   DATABASE_URL="postgres://..." pnpm run check-notice-scope-default
   ```
3. **Run Dry Run (zero changes; prints table counts only, zero PII):**
   ```bash
   DATABASE_URL="postgres://..." pnpm run delete-enquiry -- --lead-id=lead_xxxxxxxx
   ```
   Confirm `leads=1` (or expected row counts across `lead_consent_events`, `lead_submission_receipts`, `lead_submission_claims`).
4. **Execute Transactional Complete Deletion:**
   Pass `--confirm=<db-host>` matching the exact hostname in `DATABASE_URL`:
   ```bash
   DATABASE_URL="postgres://..." pnpm run delete-enquiry -- --lead-id=lead_xxxxxxxx --confirm=<db-host>
   ```
   The script locks the target row inside ONE PostgreSQL transaction (`SELECT ... FOR UPDATE`), deletes children first (`lead_consent_events`, `lead_submission_receipts`, `lead_submission_claims`), and then deletes the `leads` row so zero orphaned child rows remain and `ON DELETE RESTRICT` stays intact.
5. **Handle Copies Outside the Database (§3):** Complete Zoho Mail deletion and review Resend log retention rules below.

---

## 3. Copies Outside the Database (Must Be Handled Separately)

1. **Zoho Mailboxes (`hello@ycnlabs.com`, `privacy@ycnlabs.com`, `leads@ycnlabs.com`):**
   - `formatOperatorLeadNotification` delivers the enquiry copy (name, email, company, answers, and `[lead_...]`) into Zoho Mail, and bounce/delivery copies may reside in `leads@ycnlabs.com`.
   - Search Zoho Mail across all three mailboxes (`hello@ycnlabs.com`, `privacy@ycnlabs.com`, `leads@ycnlabs.com`) for both the `lead_id` and the visitor's email address.
   - Delete matching operator notification emails, bounce notices, and any reply thread with the visitor, then permanently purge them from Trash / Deleted Items.
2. **Resend Email Logs:**
   - Resend stores message logs/metadata for the provider's configured plan retention period (`VISITOR_ACK_EMAIL` contains zero visitor-typed content; operator notifications include enquiry fields in email content).
   - No local Resend database copy exists; note Resend's log retention window and follow Resend account controls when answering deletion requests or completing M13 retention checks.
3. **Upstash Redis Rate-Limit Keys:**
   - Keys are `ratelimit:<env>:contact:<hmac>` (`analytics: false`, 1-hour sliding window). They store only keyed HMAC-SHA-256 IP/IPv6-prefix hashes with automatic 1-hour expiry and contain **no names, emails, enquiry text, or `lead_id`**.
4. **Application Logs & Sentry:**
   - Structured API audit logs record only `{ requestId, route, status, durationMs, leadId?, notificationStatus?, errorCategory? }` (never email, enquiry body, or IP headers).
   - Sentry is **off at V1 launch** (`DECISION-064` D2; `SENTRY_DSN` unset).

---

## 4. Scheduled Monthly Retention Clean-Up

**Retention period pending Owner decision (8 Dec 2026). Do not run until decided.**

*(Reference procedure preserved for use only after the Owner finalizes the retention period and monthly execution day and `#1` confirms Policy v2):*
- Retention eligibility is evaluated strictly in SQL using `COALESCE(last_meaningful_contact_at, created_at) < now() - make_interval(months => N)`.
- Dry run (always required first, explicit `--months=<N>` with no default):
  ```bash
  DATABASE_URL="postgres://..." pnpm run delete-enquiry -- --retention --months=<N>
  ```
- Execution requires BOTH `--confirm=<db-host>` and `--expect-count=<N>` matching the dry-run count (`SELECT ... FOR UPDATE` aborts if locked count differs).

---

## 5. Pre-0004 Schema Default Verification & `0005` Migration Notes

Run before executing `0004_notice_scope.sql` or checking any configured PostgreSQL database:
```bash
DATABASE_URL="postgres://..." pnpm run check-notice-scope-default
```
Runs inside a `BEGIN READ ONLY` transaction and exits `0` only if `privacy_notice_versions.environment_scope` defaults to `'nonproduction'` and the `environment_scope` `CHECK` constraint is present.

**`0005_two_forms_and_brief.sql` Legacy Row Constraint Note (`#5 N1`):**  
Migration `0005` validates `char_length(email) <= 254` against existing rows (legacy schema allowed `255`). A legacy row with a 255-character email would abort `0005` safely via transaction rollback without partial changes.

---

## 6. Data-Subject Export ("What We Hold") Query (`#5 M3`)

When a visitor requests a copy of their enquiry data via `privacy@ycnlabs.com`, run the read-only export query below (replace `<email>` with normalized lowercase email) so both Quick Contact, Project Brief, and legacy columns are included:
```sql
SELECT
  l.lead_id,
  l.enquiry_kind,
  l.name,
  l.email,
  l.company,
  l.preferred_contact_method,
  l.topic,
  l.message,
  l.business_type,
  l.service,
  l.goals,
  l.features,
  l.pages,
  l.content_readiness,
  l.budget_range,
  l.timeline,
  l.note,
  l.project_type,
  l.budget,
  l.what_happens_today,
  l.what_to_change,
  l.status,
  l.notification_status,
  l.created_at,
  l.updated_at,
  e.event_id,
  e.purpose_code,
  e.event_action,
  e.processing_basis_code,
  e.notice_version_id,
  e.occurred_at
FROM leads l
LEFT JOIN lead_consent_events e ON e.lead_id = l.lead_id
WHERE lower(l.email) = lower('<email>')
ORDER BY l.created_at ASC, e.occurred_at ASC;
```
