import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accept, holdOutreach, withdrawVerified } from "../lib/chat/store";
import { dispatch, notificationPath, type Capture } from "../lib/chat/alerts";
import { createSchema, updateSchema, noticeHash, sha, testNotice } from "../lib/chat/contract";
import { copyRevision, copySha256 } from "../lib/chat/copy";
import { settings, type Settings } from "../lib/chat/gate";
import { handler } from "../lib/chat/handler";

const url = process.env.DATABASE_URL ?? "";
if (process.env.NEXT_PUBLIC_SITE_ENV !== "test" ||
    !/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/ycn_chat_a_test$/.test(url) ||
    ["RESEND_API_KEY", "LEAD_DESTINATION_EMAIL", "UPSTASH_REDIS_REST_URL",
      "UPSTASH_REDIS_REST_TOKEN", "SENTRY_DSN", "RATE_LIMIT_HASH_SECRET",
      "NETLIFY", "VERCEL"].some(k => process.env[k])) {
  throw new Error("Disposable loopback PostgreSQL only");
}
const name = "chat_test_" + randomUUID().replaceAll("-", "");
const options = { prepare: false, onnotice: () => {} };
const admin = postgres(url, { ...options, max: 1 });
let created = false;
let sql: postgres.Sql;
let cfg: Settings;
beforeAll(async () => {
  const [target] = await admin`SELECT current_database() AS db`;
  expect(target.db).toBe("ycn_chat_a_test");
  await admin`CREATE DATABASE ${admin(name)}`;
  created = true;
  vi.stubEnv("DATABASE_URL", url.replace("ycn_chat_a_test", name));
  vi.stubEnv("CHAT_ENABLED", "1");
  vi.stubEnv("CHAT_ORIGIN", "http://127.0.0.1:3196");
  vi.stubEnv("RATE_LIMIT_HASH_SECRET", randomBytes(32).toString("hex"));
  cfg = settings();
  sql = postgres(cfg.url, { ...options, max: 1 });
  const [db] = await sql`SELECT current_database() AS db`;
  expect(db.db).toBe(name);
  await sql.unsafe(await readFile("lib/db/migrations/STAGING_BOOTSTRAP_ALL.sql", "utf8"));
  await sql.end();
  sql = postgres(cfg.url, { ...options, max: 8 });
  await sql`INSERT INTO privacy_notice_versions
    (notice_version_id, notice_type, status, default_enquiry_basis_code, covers_enquiry_processing,
      content_snapshot, content_sha256, published_at, effective_at, owner_approved_by, owner_approved_at)
    VALUES (${testNotice.id},'enquiry','published_immutable','consent',true,
      ${testNotice.body},${noticeHash},now(),now(),'Synthetic fixture only',now())`;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  try {
    await sql?.end();
    if (created && /^chat_test_[a-f0-9]{32}$/.test(name)) await admin`DROP DATABASE ${admin(name)}`;
  } finally {
    await admin.end();
  }
});

function initial() {
  return createSchema.parse({
    messageId: randomUUID(), name: "Synthetic Tester", need: "<demo> " + randomUUID(),
    mobile: "9876543210", noticeVersionId: testNotice.id, noticeSha256: noticeHash,
    copyRevision, copySha256, startConfirmed: true, contactAgreement: true,
  });
}
function step(expectedRevision: number, fields: object) {
  return updateSchema.parse({ expectedRevision, messageId: randomUUID(), ...fields });
}
const business = () => step(0, { step: "business", business: "Synthetic shop" });
const method = (method: string) => step(1, { step: "method", method });
async function start() {
  const result = await accept(sql, cfg, initial());
  expect(result.status).toBe(201);
  const token = result.body.updateToken!;
  const send = (answer: ReturnType<typeof step>) => accept(sql, cfg, answer, token);
  return { id: result.alert!.leadId, token, alert: result.alert!, send };
}
function capture() {
  return {
    owner: vi.fn<Capture["owner"]>().mockResolvedValue("accepted"),
    visitor: vi.fn<Capture["visitor"]>().mockResolvedValue(undefined),
  };
}

test("simultaneous retries and semantic aliases create one lead, one claim and two grants", async () => {
  const data = initial();
  const alias = { ...data, messageId: randomUUID() };
  const results = await Promise.all([data, data, alias, alias].map(body => accept(sql, cfg, body)));
  expect(results.filter(r => r.status === 201)).toHaveLength(1);
  const winner = results.find(r => r.alert)!;
  const id = winner.alert!.leadId;
  const token = winner.body.updateToken!;
  expect(token).toMatch(/^[0-9a-f]{64}$/);
  for (const result of results.filter(r => r !== winner)) {
    expect(result).toEqual({ status: 200, body: { accepted: true } });
  }
  const rows = await sql`SELECT *, chat_token_expires_at - created_at AS lifetime,
    extract(epoch from chat_token_expires_at - last_meaningful_contact_at)::int AS seconds
    FROM leads WHERE message=${data.need}`;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ phone: "+91" + data.mobile, email: null,
    chat_token_hash: sha(token), seconds: 1800, chat_revision: 0 });
  const events = await sql`SELECT * FROM lead_consent_events WHERE lead_id=${id}`;
  expect(events).toHaveLength(4);
  expect(events.filter(e => e.event_action === "granted").map(e => e.outreach_channel).sort())
    .toEqual(["phone", "whatsapp"]);
  expect(events.every(e => e.evidence_metadata.copySha256 === copySha256)).toBe(true);
  const receipts = await sql`SELECT * FROM lead_submission_receipts WHERE lead_id=${id}`;
  expect(receipts).toHaveLength(2);
  expect(JSON.stringify([rows, receipts, events])).not.toContain(token);
  expect(JSON.stringify([receipts, events])).not.toContain(data.mobile);
  expect(await sql`SELECT id FROM lead_submission_claims WHERE lead_id=${id}`).toHaveLength(1);
  await expect(accept(sql, cfg, { ...data, need: "changed" })).rejects.toMatchObject({ status: 409 });
  await sql`UPDATE lead_submission_claims SET expires_at=now() WHERE lead_id=${id}`;
  for (const body of [data, alias]) expect((await accept(sql, cfg, body)).body).toEqual({ accepted: true });
  expect((await accept(sql, cfg, { ...data, messageId: randomUUID() })).status).toBe(201);
});

test("write once, valid token, step order, scoped receipt and unchanged absolute expiry", async () => {
  const a = await start();
  const b = await start();
  const q4 = business();
  await expect(accept(sql, cfg, q4, "f".repeat(64))).rejects.toMatchObject({ status: 401 });
  await expect(a.send(method("phone"))).rejects.toMatchObject({ status: 409 });
  const success = await a.send(q4);
  await expect(b.send(q4)).rejects.toMatchObject({ status: 409 });
  await expect(a.send(business())).rejects.toMatchObject({ status: 409 });
  await expect(a.send(updateSchema.parse({ ...q4, business: "New" }))).rejects.toMatchObject({ status: 409 });
  const choices = await Promise.allSettled([a.send(method("phone")), a.send(method("whatsapp"))]);
  expect(choices.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(choices.find(r => r.status === "rejected")?.reason.status).toBe(409);
  expect(await a.send(q4)).toEqual(success);
  await sql`UPDATE leads SET chat_token_expires_at=now() WHERE lead_id=${a.id}`;
  await expect(a.send(q4)).rejects.toMatchObject({ status: 401 });
  await expect(a.send(step(2, { step: "more", skip: true }))).rejects.toMatchObject({ status: 401 });
});

test("expiry during a row lock wait blocks mutation after the lock", async () => {
  const a = await start();
  await sql`UPDATE leads SET chat_token_expires_at=clock_timestamp()+interval '600 milliseconds'
    WHERE lead_id=${a.id}`;
  let check: Promise<unknown> | undefined;
  await sql.begin(async tx => {
    await tx`SELECT lead_id FROM leads WHERE lead_id=${a.id} FOR UPDATE`;
    check = expect(a.send(business())).rejects.toMatchObject({ status: 401 });
    await tx`SELECT pg_sleep(0.8)`;
  });
  await check;
  expect((await sql`SELECT chat_revision FROM leads WHERE lead_id=${a.id}`)[0].chat_revision).toBe(0);
});

test.each(["phone", "whatsapp", "email"])("%s completion, replay and atomic alert claims", async choice => {
  const a = await start();
  const mail = capture();
  await Promise.all([dispatch(sql, cfg, a.alert, mail), dispatch(sql, cfg, a.alert, mail)]);
  expect(mail.owner).toHaveBeenCalledTimes(1);
  expect(mail.owner.mock.calls[0][0].html).toContain("&lt;demo&gt;");
  expect(mail.owner.mock.calls[0][0].subject).not.toContain("Synthetic");
  await a.send(business());
  await a.send(method(choice));
  if (choice === "email") {
    await expect(a.send(step(2, { step: "more", skip: true }))).rejects.toMatchObject({ status: 409 });
    await a.send(step(2, { step: "email", email: "Demo@example.invalid", emailAgreement: true }));
  }
  expect(mail.visitor).not.toHaveBeenCalled();
  const last = choice === "email" ? step(3, { step: "more", note: "Test note" })
    : step(2, { step: "more", skip: true });
  const results = await Promise.all([a.send(last), a.send(last)]);
  expect(results[0].body).toEqual(results[1].body);
  expect(results.filter(r => r.alert)).toHaveLength(1);
  const alert = results.find(r => r.alert)!.alert!;
  await Promise.all([dispatch(sql, cfg, alert, mail), dispatch(sql, cfg, alert, mail)]);
  expect(mail.owner).toHaveBeenCalledTimes(2);
  expect(mail.visitor).toHaveBeenCalledTimes(choice === "email" ? 1 : 0);
  if (choice === "email") {
    expect(mail.visitor.mock.calls[0][0]).toBe("demo@example.invalid");
    expect(mail.visitor.mock.calls[0][1].text).not.toContain("Test note");
  }
  const [row] = await sql`SELECT * FROM leads WHERE lead_id=${a.id}`;
  expect(row).toMatchObject({ chat_step: "complete", chat_reply_method: choice,
    notification_status: "sent", chat_completion_status: "sent", notification_attempts: 1 });
  expect((await a.send(last)).alert).toBeUndefined();
  const grants = await sql`SELECT outreach_channel FROM lead_consent_events WHERE lead_id=${a.id}
    AND event_action='granted'`;
  expect(grants.map(e => e.outreach_channel).sort()).toEqual(
    choice === "email" ? ["email", "phone", "whatsapp"] : ["phone", "whatsapp"]);
  await withdrawVerified(sql, cfg, a.id, choice as "phone" | "whatsapp" | "email");
  await expect(a.send(last)).rejects.toMatchObject({ status: 401 });
  expect((await sql`SELECT chat_token_hash,chat_token_expires_at FROM leads WHERE lead_id=${a.id}`)[0])
    .toEqual({ chat_token_hash: null, chat_token_expires_at: null });
  expect(await sql`SELECT event_id FROM lead_consent_events WHERE lead_id=${a.id}
    AND event_action='withdrawn' AND outreach_channel=${choice}`).toHaveLength(1);
});

test("ambiguous delivery needs event-specific manual reconciliation, no automatic takeover", async () => {
  const a = await start();
  const mail = capture();
  mail.owner.mockRejectedValueOnce(new Error("synthetic private detail"));
  await dispatch(sql, cfg, a.alert, mail);
  await dispatch(sql, cfg, a.alert, mail);
  expect(mail.owner).toHaveBeenCalledTimes(1);
  const [row] = await sql`SELECT notification_status,last_notification_error,
    last_notification_attempt_at::text AS stamp FROM leads WHERE lead_id=${a.id}`;
  expect(row).toMatchObject({ notification_status: "unknown", last_notification_error: "unknown" });
  const retry = { authorized: true, confirmedNotDelivered: true, previous: "unknown", attempt: row.stamp } as const;
  mail.owner.mockResolvedValueOnce("rejected");
  await dispatch(sql, cfg, a.alert, mail, retry);
  await dispatch(sql, cfg, a.alert, mail, retry);
  expect(mail.owner).toHaveBeenCalledTimes(2);
  expect((await sql`SELECT notification_status FROM leads WHERE lead_id=${a.id}`)[0].notification_status).toBe("failed");
  await withdrawVerified(sql, cfg, a.id, "phone");
  await dispatch(sql, cfg, a.alert, mail, { ...retry, previous: "failed" });
  expect(mail.owner).toHaveBeenCalledTimes(2);
});

test("invalid notice and disabled switch supersede receipt replay", async () => {
  const q3 = initial();
  await accept(sql, cfg, q3);
  await expect(accept(sql, cfg, { ...q3, copySha256: "0".repeat(64) })).rejects.toMatchObject({ status: 409 });
  await sql`UPDATE privacy_notice_versions SET status='superseded' WHERE notice_version_id=${testNotice.id}`;
  try {
    await expect(accept(sql, cfg, q3)).rejects.toMatchObject({ status: 503 });
  } finally {
    await sql`UPDATE privacy_notice_versions SET status='published_immutable' WHERE notice_version_id=${testNotice.id}`;
  }
  vi.stubEnv("CHAT_ENABLED", "0");
  try {
    await expect(accept(sql, cfg, q3)).rejects.toMatchObject({ status: 503 });
  } finally {
    vi.stubEnv("CHAT_ENABLED", "1");
  }
});

test("HTTP responses never serialize internal references and test-mode delivery is suppressed", async () => {
  const create = handler("create", () => sql);
  const update = handler("update", () => sql);
  const q3 = initial();
  const request = (input: object, token?: string) => new Request(cfg.origin, {
    method: "POST", body: JSON.stringify(input), headers: {
      origin: cfg.origin, "content-type": "application/json", "x-nf-client-connection-ip": "192.0.2.9",
      ...(token ? { "x-chat-update": token } : {}),
    },
  });
  const saved = await create(request(q3));
  expect(saved.status).toBe(201);
  const body = await saved.json();
  expect(Object.keys(body).sort()).toEqual(["accepted", "expiresAt", "next", "revision", "updateToken"]);
  expect(await (await create(request(q3))).json()).toEqual({ accepted: true });
  const answer = await update(request(business(), body.updateToken));
  expect(await answer.json()).toEqual({ accepted: true, next: "method", revision: 1 });
  const [row] = await sql`SELECT notification_status FROM leads WHERE message=${q3.need}`;
  expect(row.notification_status).toBe("skipped");
});

test("missing grants, pending verification and namespace mismatch suppress edits and handoffs", async () => {
  const mail = capture();
  for (const scenario of ["hold", "namespace", "grant"]) {
    const a = await start();
    if (scenario === "hold") await holdOutreach(sql, cfg, a.id);
    if (scenario === "namespace") await sql`UPDATE leads SET chat_namespace='other' WHERE lead_id=${a.id}`;
    if (scenario === "grant") await sql`DELETE FROM lead_consent_events
      WHERE lead_id=${a.id} AND outreach_channel='phone'`;
    await expect(a.send(business())).rejects.toMatchObject({ status: 401 });
    await dispatch(sql, cfg, a.alert, mail);
    expect(await sql`SELECT 1 FROM lead_consent_events WHERE lead_id=${a.id}
      AND event_action='withdrawn'`).toHaveLength(0);
  }
  expect(mail.owner).not.toHaveBeenCalled();
});

test("receipt failure rolls back lead, claim and grant evidence", async () => {
  const data = initial();
  const [before] = await sql`SELECT (SELECT count(*) FROM leads) AS leads,
    (SELECT count(*) FROM lead_consent_events) AS events,
    (SELECT count(*) FROM lead_submission_claims) AS claims`;
  await sql`ALTER TABLE lead_submission_receipts ADD CONSTRAINT test_failure CHECK (false) NOT VALID`;
  try {
    await expect(accept(sql, cfg, data)).rejects.toMatchObject({ code: "23514" });
  } finally {
    await sql`ALTER TABLE lead_submission_receipts DROP CONSTRAINT test_failure`;
  }
  const [after] = await sql`SELECT (SELECT count(*) FROM leads) AS leads,
    (SELECT count(*) FROM lead_consent_events) AS events,
    (SELECT count(*) FROM lead_submission_claims) AS claims`;
  expect(after).toEqual(before);
});

test("five admitted chats produce at most ten owner and five courtesy messages including races", async () => {
  const send = vi.fn<Parameters<typeof notificationPath>[0]>().mockResolvedValue({
    data: { id: "synthetic" }, error: null,
  });
  const destination = "owner@example.invalid";
  const mail = notificationPath(send, destination);
  for (let i = 0; i < 5; i++) {
    const a = await start();
    await dispatch(sql, cfg, a.alert, mail);
    const answers = [business(), method("email"),
      step(2, { step: "email", email: "test@example.invalid", emailAgreement: true }),
      step(3, { step: "more", skip: true })];
    for (const answer of answers) {
      const saved = await a.send(answer);
      const retry = await a.send(answer);
      expect(retry.body).toEqual(saved.body);
      expect(retry.alert).toBeUndefined();
      if (saved.alert) await Promise.all([dispatch(sql, cfg, saved.alert, mail),
        dispatch(sql, cfg, saved.alert, mail)]);
    }
  }
  const messages = send.mock.calls.map(([message]) => message);
  expect(messages).toHaveLength(15);
  expect(messages.filter(m => m.to === destination)).toHaveLength(10);
  expect(messages.filter(m => m.to === "test@example.invalid")).toHaveLength(5);
  for (const message of messages) {
    expect(message).not.toHaveProperty("replyTo");
    expect(message.subject).not.toContain("Synthetic");
  }
});

test("interrupted completion claim stays put until inspected and manual recovery never sends visitor mail", async () => {
  const a = await start();
  await a.send(business());
  await a.send(method("email"));
  await a.send(step(2, { step: "email", email: "test@example.invalid", emailAgreement: true }));
  const { alert } = await a.send(step(3, { step: "more", skip: true }));
  const [row] = await sql`UPDATE leads SET chat_completion_status='sending',
    chat_completion_attempted_at=clock_timestamp()-interval '1 day'
    WHERE lead_id=${a.id} RETURNING chat_completion_attempted_at::text AS stamp`;
  const mail = capture();
  await dispatch(sql, cfg, alert!, mail);
  expect(mail.owner).not.toHaveBeenCalled();
  const retry = { authorized: true, confirmedNotDelivered: true, previous: "sending", attempt: row.stamp } as const;
  await Promise.all([dispatch(sql, cfg, alert!, mail, retry), dispatch(sql, cfg, alert!, mail, retry)]);
  expect(mail.owner).toHaveBeenCalledTimes(1);
  expect(mail.visitor).not.toHaveBeenCalled();
  expect((await sql`SELECT chat_completion_status, notification_status FROM leads WHERE lead_id=${a.id}`)[0])
    .toEqual({ chat_completion_status: "sent", notification_status: "pending" });
});

test("a withdrawal wins an equal captured_at even when the grant has a higher event_id", async () => {
  const a = await start();
  await withdrawVerified(sql, cfg, a.id, "phone");
  // Build the tie entirely in disposable Postgres so microseconds survive.
  // With event_id alone the grant would win and a second withdrawal would be written.
  const tied = await sql`INSERT INTO lead_consent_events
    (event_id, lead_id, purpose_code, event_action, processing_basis_code, notice_version_id,
     outreach_channel, occurred_at, captured_at, source_channel, form_revision, evidence_metadata)
    SELECT w.event_id || '-grant', g.lead_id, g.purpose_code, g.event_action,
      g.processing_basis_code, g.notice_version_id, g.outreach_channel, w.occurred_at,
      w.captured_at, g.source_channel, g.form_revision, g.evidence_metadata
    FROM lead_consent_events g JOIN lead_consent_events w USING (lead_id, outreach_channel)
    WHERE g.lead_id=${a.id} AND g.outreach_channel='phone'
      AND g.event_action='granted' AND w.event_action='withdrawn'
    RETURNING event_id`;
  expect(tied).toHaveLength(1);
  const events = () => sql`SELECT event_id, event_action, captured_at::text AS stamp
    FROM lead_consent_events WHERE lead_id=${a.id} AND outreach_channel='phone'
    ORDER BY captured_at DESC, event_id DESC`;
  const before = await events();
  expect(before[0]).toMatchObject({ event_id: tied[0].event_id, event_action: "granted" });
  expect(before[1]).toMatchObject({ event_action: "withdrawn", stamp: before[0].stamp });
  await withdrawVerified(sql, cfg, a.id, "phone");
  expect([...(await events())]).toEqual([...before]);
  await expect(a.send(business())).rejects.toMatchObject({ status: 401 });
});
