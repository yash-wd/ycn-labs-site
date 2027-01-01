import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import postgres from "postgres";
import { assertCurrentScript, ChatError, nextStep, sha,
  type Create, type Update } from "./contract";
import { chatCopy, copyRevision, copySha256 } from "./copy";
import { assertEnabled, type Settings } from "./gate";

type Tx = postgres.TransactionSql;
type Input = Create | Update;
type Channel = "phone" | "whatsapp" | "email";
type Event = "notice_presented" | "processing_recorded" | "granted" | "withdrawn";
export type Alert = { leadId: string; kind: "creation" | "completion" };
export type Result = {
  status: 200 | 201;
  body: { accepted: true; next?: string; revision?: number; updateToken?: string; expiresAt?: string };
  alert?: Alert; // Internal only. Never serialize the wrapper.
};

function digest(cfg: Settings, ...parts: unknown[]) {
  return createHmac("sha256", cfg.secret).update(JSON.stringify([cfg.namespace, ...parts])).digest("hex");
}

async function lock(tx: Tx, key: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export async function requireNotice(tx: Tx, cfg: Settings) {
  const [row] = await tx`SELECT content_snapshot FROM privacy_notice_versions
    WHERE notice_version_id=${cfg.notice.id} AND content_sha256=${cfg.notice.hash}
      AND status='published_immutable' AND environment_scope=${cfg.notice.scope}
      AND notice_type='enquiry' AND covers_enquiry_processing AND NOT covers_product_updates_email
      AND default_enquiry_basis_code=${cfg.notice.processingBasis} AND locale='en-IN' AND jurisdiction_scope='IN'
      AND length(trim(owner_approved_by))>0 AND owner_approved_at <= clock_timestamp()
      AND effective_at <= clock_timestamp() AND published_at <= clock_timestamp()
      AND superseded_at IS NULL FOR SHARE`;
  if (!row || sha(row.content_snapshot) !== cfg.notice.hash || sha(JSON.stringify(chatCopy)) !== copySha256) {
    throw new ChatError(503, "NOTICE_UNAVAILABLE");
  }
}

async function evidence(tx: Tx, cfg: Settings, leadId: string, action: Event, channel: Channel | null,
  metadata: Record<string, string | boolean | number>) {
  const basis = channel ? cfg.notice.grantBasis : cfg.notice.processingBasis;
  const data = { ...metadata, noticeSha256: cfg.notice.hash, copySha256 };
  await tx`INSERT INTO lead_consent_events
    (event_id, lead_id, purpose_code, event_action, processing_basis_code, notice_version_id,
     outreach_channel, occurred_at, captured_at, source_channel, form_revision, evidence_metadata)
    VALUES (${randomUUID()}, ${leadId}, 'enquiry_processing', ${action}, ${basis}, ${cfg.notice.id},
      ${channel}, clock_timestamp(), clock_timestamp(), 'chat', ${copyRevision}, ${tx.json(data)})`;
}

async function receipt(tx: Tx, cfg: Settings, key: string, hash: string, leadId?: string) {
  const [previous] = await tx`SELECT lead_id, payload_digest FROM lead_submission_receipts
    WHERE idempotency_key=${key} AND environment_namespace=${cfg.namespace}
      AND enquiry_notice_version_id=${cfg.notice.id}`;
  if (previous && (previous.payload_digest !== hash || (leadId && previous.lead_id !== leadId))) {
    throw new ChatError(409, "REQUEST_CONFLICT");
  }
  return Boolean(previous);
}

async function recordReceipt(tx: Tx, cfg: Settings, key: string, hash: string, id: string) {
  await tx`INSERT INTO lead_submission_receipts
    (idempotency_key,environment_namespace,lead_id,payload_digest,enquiry_notice_version_id)
    VALUES (${key},${cfg.namespace},${id},${hash},${cfg.notice.id})`;
}

const duplicate: Result = { status: 200, body: { accepted: true } };

async function create(tx: Tx, cfg: Settings, key: string, input: Create): Promise<Result> {
  assertCurrentScript(input, cfg.notice);
  const phone = "+91" + input.mobile;
  const payload = digest(cfg, key, input);
  if (await receipt(tx, cfg, key, payload)) return duplicate;

  const fingerprint = digest(cfg, "create", input.need, input.name, phone,
    input.noticeVersionId, input.noticeSha256, input.copyRevision, input.copySha256);
  await lock(tx, cfg.namespace + ":claim:" + fingerprint);
  const [winner] = await tx`SELECT l.lead_id FROM lead_submission_claims c
    JOIN leads l ON l.lead_id=c.lead_id
    WHERE c.environment_namespace=${cfg.namespace} AND c.fingerprint_hmac=${fingerprint}
      AND c.expires_at>clock_timestamp() AND c.notice_version_id=${cfg.notice.id}
      AND l.enquiry_kind='chat' AND l.chat_namespace=${cfg.namespace} FOR KEY SHARE OF l`;
  if (winner) {
    await recordReceipt(tx, cfg, key, payload, winner.lead_id);
    return duplicate;
  }

  const id = "lead_" + randomUUID();
  const token = randomBytes(32).toString("hex");
  const [row] = await tx`INSERT INTO leads
    (lead_id, idempotency_key, enquiry_kind, name, message, phone, chat_step, chat_revision,
     chat_namespace, chat_notice_id, chat_token_hash, chat_token_expires_at,
     last_meaningful_contact_at, notification_status)
    VALUES (${id},${key},'chat',${input.name},${input.need},${phone},'business',0,
      ${cfg.namespace},${cfg.notice.id},${sha(token)},clock_timestamp()+interval '30 minutes',
      clock_timestamp(),'pending') RETURNING chat_token_expires_at`;
  const meta = { requestId: randomUUID(), messageId: input.messageId, step: "mobile",
    revision: 0, startConfirmed: true, contactAgreement: true };
  await evidence(tx, cfg, id, "notice_presented", null, meta);
  await evidence(tx, cfg, id, "processing_recorded", null, meta);
  await evidence(tx, cfg, id, "granted", "phone", meta);
  await evidence(tx, cfg, id, "granted", "whatsapp", meta);
  const claim = await tx`INSERT INTO lead_submission_claims
    (environment_namespace,fingerprint_hmac,lead_id,notice_version_id,expires_at)
    VALUES (${cfg.namespace},${fingerprint},${id},${cfg.notice.id},clock_timestamp()+interval '10 minutes')
    ON CONFLICT (environment_namespace,fingerprint_hmac) DO UPDATE
      SET lead_id=excluded.lead_id, notice_version_id=excluded.notice_version_id,
          expires_at=excluded.expires_at, updated_at=clock_timestamp()
      WHERE lead_submission_claims.expires_at<=clock_timestamp()
    RETURNING lead_id`;
  if (!claim.length) throw new ChatError(409, "REQUEST_CONFLICT");
  await recordReceipt(tx, cfg, key, payload, id);
  return {
    status: 201, body: { accepted: true, revision: 0, next: "business",
      updateToken: token, expiresAt: row.chat_token_expires_at.toISOString() },
    alert: { leadId: id, kind: "creation" },
  };
}

function invalidToken() {
  return new ChatError(401, "INVALID_TOKEN");
}

async function update(tx: Tx, cfg: Settings, key: string, input: Update, tokenHash: string): Promise<Result> {
  const [row] = await tx`SELECT lead_id, chat_revision, chat_step, chat_token_hash, chat_notice_id
    FROM leads WHERE enquiry_kind='chat' AND chat_namespace=${cfg.namespace}
      AND chat_token_hash=${tokenHash} FOR UPDATE`;
  const expected = Buffer.from(row?.chat_token_hash ?? "0".repeat(64), "hex");
  if (!timingSafeEqual(expected, Buffer.from(tokenHash, "hex")) || !row) throw invalidToken();
  const id: string = row.lead_id;
  // now() is transaction start. Also check wall time after any row-lock wait.
  const [eligible] = await tx`SELECT 1 FROM leads WHERE lead_id=${id}
    AND (SELECT count(DISTINCT outreach_channel) FROM lead_consent_events
      WHERE lead_id=${id} AND purpose_code='enquiry_processing' AND event_action='granted'
      AND source_channel='chat' AND notice_version_id=${cfg.notice.id}
      AND outreach_channel IN ('phone','whatsapp'))=2
    AND (email IS NULL OR EXISTS (SELECT 1 FROM lead_consent_events WHERE lead_id=${id}
      AND purpose_code='enquiry_processing' AND event_action='granted' AND outreach_channel='email'
      AND source_channel='chat' AND notice_version_id=${cfg.notice.id}))
    AND chat_token_expires_at>now() AND chat_token_expires_at>clock_timestamp()
    AND NOT EXISTS (SELECT 1 FROM lead_consent_events
      WHERE lead_id=${id} AND event_action='withdrawn')`;
  if (!eligible || row.chat_notice_id !== cfg.notice.id) throw invalidToken();
  const hash = digest(cfg, key, id, input);
  const revision = input.expectedRevision + 1;
  const next = nextStep(input);
  const result: Result = { status: 200, body: { accepted: true, revision, next } };
  if (await receipt(tx, cfg, key, hash, id)) return result;
  if (row.chat_step !== input.step || row.chat_revision !== input.expectedRevision) {
    throw new ChatError(409, "STEP_CONFLICT");
  }

  const fields = input.step === "business" ? tx`business_type=${input.business}`
    : input.step === "method" ? tx`chat_reply_method=${input.method}`
    : input.step === "email" ? tx`email=${input.email}`
    : tx`note=${"note" in input ? input.note : null}, chat_completed_at=clock_timestamp(),
        chat_completion_status='pending'`;
  const saved = await tx`UPDATE leads SET ${fields}, chat_step=${next}, chat_revision=${revision},
      updated_at=clock_timestamp(), last_meaningful_contact_at=clock_timestamp()
    WHERE lead_id=${id} AND chat_step=${input.step} AND chat_revision=${input.expectedRevision}
      AND chat_token_expires_at>clock_timestamp() RETURNING lead_id`;
  if (!saved.length) throw invalidToken();
  const meta = { requestId: randomUUID(), messageId: input.messageId, step: input.step, revision,
    ...(input.step === "method" ? { preference: input.method } : {}),
    ...(input.step === "more" ? { skipped: "skip" in input } : {}) };
  await evidence(tx, cfg, id, "processing_recorded", null, meta);
  if (input.step === "email") await evidence(tx, cfg, id, "granted", "email", { ...meta, emailAgreement: true });
  await recordReceipt(tx, cfg, key, hash, id);
  if (next === "complete") result.alert = { leadId: id, kind: "completion" };
  return result;
}

export async function accept(sql: postgres.Sql, cfg: Settings, input: Input, token?: string) {
  const isUpdate = "step" in input;
  if (isUpdate && (!token || !/^[0-9a-f]{64}$/.test(token))) throw invalidToken();
  const key = cfg.namespace + (isUpdate ? ":update:" : ":create:") + input.messageId;
  for (let attempt = 0; ; attempt++) {
    try {
      return await sql.begin(async tx => {
        assertEnabled(cfg);
        await lock(tx, key);
        await requireNotice(tx, cfg);
        assertEnabled(cfg);
        const result = "step" in input
          ? await update(tx, cfg, key, input, sha(token!))
          : await create(tx, cfg, key, input);
        assertEnabled(cfg);
        return result;
      });
    } catch (e) {
      // Re-read the committed winner in a new transaction, never inside an aborted one.
      if (attempt === 0 && e instanceof postgres.PostgresError && e.code === "23505") continue;
      throw e;
    }
  }
}

// A private hold stops outreach immediately, without recording an unverified
// withdrawal. No public hold/resume operation or token reissue.
async function suppress(tx: Tx, cfg: Settings, id: string) {
  await tx`UPDATE leads SET chat_token_hash=NULL, chat_token_expires_at=NULL,
    notification_status=CASE WHEN notification_status='pending' THEN 'skipped' ELSE notification_status END,
    chat_completion_status=CASE WHEN chat_completion_status='pending' THEN 'skipped' ELSE chat_completion_status END
    WHERE lead_id=${id} AND enquiry_kind='chat' AND chat_namespace=${cfg.namespace}
      AND chat_notice_id=${cfg.notice.id}`;
}

export async function holdOutreach(sql: postgres.Sql, cfg: Settings, id: string) {
  await sql.begin(async tx => {
    assertEnabled(cfg);
    await suppress(tx, cfg, id);
  });
}

// Internal operation only. A preference alone is never evidence of withdrawal.
export async function withdrawVerified(sql: postgres.Sql, cfg: Settings, id: string, channel: Channel) {
  return sql.begin(async tx => {
    assertEnabled(cfg);
    const [lead] = await tx`SELECT chat_revision FROM leads WHERE lead_id=${id}
      AND chat_namespace=${cfg.namespace} AND chat_notice_id=${cfg.notice.id} FOR UPDATE`;
    if (!lead) throw new ChatError(409, "MISSING_ENQUIRY");
    const [grant] = await tx`SELECT event_action FROM lead_consent_events WHERE lead_id=${id}
      AND outreach_channel=${channel} AND purpose_code='enquiry_processing'
      ORDER BY captured_at DESC, (event_action = 'withdrawn') DESC, event_id DESC LIMIT 1`;
    if (grant?.event_action === "withdrawn") return;
    if (grant?.event_action !== "granted") throw new ChatError(409, "MISSING_GRANT");
    await evidence(tx, cfg, id, "withdrawn", channel, { requestId: randomUUID(), messageId: randomUUID(),
      step: "withdrawal", revision: lead.chat_revision });
    await suppress(tx, cfg, id);
    assertEnabled(cfg);
  });
}
