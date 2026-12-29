import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { expect, test, vi } from "vitest";
import { productionFixture, synthetic } from "./chat-synthetic";
import { settings } from "../lib/chat/gate";
import { handler } from "../lib/chat/handler";
import { retryAlert } from "../lib/chat/retry";
import { copyRevision, copySha256 } from "../lib/chat/copy";
import { withdrawVerified } from "../lib/chat/store";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => ({ Ratelimit: class {
  static slidingWindow = (count: number) => count;
  constructor(private options: { limiter: number }) {}
  async limit() {
    return { success: true, limit: this.options.limiter, remaining: 0, reset: Date.now() + 5000 };
  }
} }));

test("production scope on disposable Postgres: notice, grants, delivery, recovery and suppression", async () => {
  const url = process.env.DATABASE_URL ?? "";
  if (process.env.NEXT_PUBLIC_SITE_ENV !== "test" ||
      !/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/ycn_chat_a_test$/.test(url) ||
      ["RESEND_API_KEY", "LEAD_DESTINATION_EMAIL", "UPSTASH_REDIS_REST_URL",
        "UPSTASH_REDIS_REST_TOKEN", "SENTRY_DSN", "RATE_LIMIT_HASH_SECRET",
        "NETLIFY", "VERCEL"].some(k => process.env[k])) throw new Error("Disposable loopback only");
  const db = "chat_test_" + randomUUID().replaceAll("-", "");
  const options = { max: 1, prepare: false, onnotice: () => {} };
  const admin = postgres(url, options);
  const sql = postgres(url.replace("ycn_chat_a_test", db), options);
  let created = false;
  try {
    expect((await admin`SELECT current_database() AS db`)[0].db).toBe("ycn_chat_a_test");
    await admin`CREATE DATABASE ${admin(db)}`;
    created = true;
    expect((await sql`SELECT current_database() AS db`)[0].db).toBe(db);
    await sql.unsafe(await readFile("lib/db/migrations/STAGING_BOOTSTRAP_ALL.sql", "utf8"));
    const env = productionFixture();
    const cfg = settings();
    const post = async (body: object, token?: string) => {
      const action = token ? "update" : "create";
      const route = handler(action, () => sql);
      return route(new Request(env.CHAT_ORIGIN + "/api/chat/" + action, {
        method: "POST", headers: { origin: env.CHAT_ORIGIN, "content-type": "application/json",
          "x-nf-client-connection-ip": "192.0.2.10", ...(token ? { "x-chat-update": token } : {}) },
        body: JSON.stringify(body),
      }));
    };
    const initial = { messageId: randomUUID(), name: "Synthetic", need: "Demo", mobile: "9876543210",
      noticeVersionId: synthetic.versionId, noticeSha256: synthetic.sha256, copyRevision, copySha256,
      startConfirmed: true, contactAgreement: true };
    expect((await post(initial)).status).toBe(503);
    await sql`INSERT INTO privacy_notice_versions
      (notice_version_id, notice_type, status, default_enquiry_basis_code, covers_enquiry_processing,
       content_snapshot, content_sha256, published_at, effective_at, owner_approved_by, owner_approved_at)
      VALUES (${synthetic.versionId},'enquiry','published_immutable',${synthetic.defaultEnquiryBasisCode},
        true,${synthetic.text},${synthetic.sha256},now(),now(),'Synthetic fixture only',now())`;
    expect((await post(initial)).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
    await sql`UPDATE privacy_notice_versions SET environment_scope='production'
      WHERE notice_version_id=${synthetic.versionId}`;
    expect((await post({ ...initial, noticeVersionId: "other" })).status).toBe(409);
    send.mockResolvedValue({ data: { id: "accepted" }, error: null })
      .mockResolvedValueOnce({ data: null, error: { statusCode: 422 } });
    const response = await post(initial);
    expect(response.status).toBe(201);
    const { updateToken } = await response.json();
    const [row] = await sql`SELECT lead_id, chat_namespace, notification_status,
      last_notification_attempt_at::text AS stamp FROM leads`;
    expect(row).toMatchObject({ chat_namespace: "production:chat:v1", notification_status: "failed" });
    expect(send.mock.calls[0][0]).toMatchObject({ to: env.LEAD_DESTINATION_EMAIL,
      from: "YCN Labs <leads@ycnlabs.com>", subject: "Guided chat creation · " + row.lead_id });
    const retry = ["creation", row.lead_id, "failed", row.stamp, "--confirmed-not-delivered"];
    expect(await retryAlert(sql, cfg, retry.with(3, "2001-01-01 00:00:00"))).toBeUndefined();
    await Promise.all([retryAlert(sql, cfg, retry), retryAlert(sql, cfg, retry)]);
    expect(send).toHaveBeenCalledTimes(2);
    expect((await post(initial)).status).toBe(200);
    const update = (expectedRevision: number, data: object) => post({
      ...data, expectedRevision, messageId: randomUUID(),
    }, updateToken);
    expect((await update(0, { step: "business", business: "Shop" })).status).toBe(200);
    expect((await update(1, { step: "method", method: "email" })).status).toBe(200);
    expect((await update(2, { step: "email", email: "demo@example.invalid", emailAgreement: true })).status).toBe(200);
    send.mockRejectedValueOnce(new Error("synthetic ambiguity"));
    expect((await update(3, { step: "more", skip: true })).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(4);
    expect(send.mock.calls[3][0].to).toBe("demo@example.invalid");
    const [done] = await sql`SELECT notification_status, chat_completion_status,
      chat_completion_attempted_at::text AS stamp FROM leads`;
    expect(done).toMatchObject({ notification_status: "sent", chat_completion_status: "unknown" });
    const completion = ["completion", row.lead_id, "unknown", done.stamp, "--confirmed-not-delivered"];
    send.mockRejectedValueOnce(new Error("ambiguous again"));
    expect(await retryAlert(sql, cfg, completion)).toBe("unknown");
    expect(send.mock.calls[4][0].to).toBe(env.LEAD_DESTINATION_EMAIL);
    await withdrawVerified(sql, cfg, row.lead_id, "phone");
    const [latest] = await sql`SELECT chat_completion_attempted_at::text AS stamp FROM leads`;
    expect(await retryAlert(sql, cfg, completion.with(3, latest.stamp))).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(5);
    const events = await sql`SELECT * FROM lead_consent_events`;
    expect(events).toHaveLength(10);
    for (const event of events) {
      expect(event.notice_version_id).toBe(synthetic.versionId);
      expect(event.evidence_metadata.noticeSha256).toBe(synthetic.sha256);
      expect(event.processing_basis_code).toBe(event.outreach_channel ? "consent" : "voluntary_provision");
    }
    expect(await sql`SELECT 1 FROM lead_submission_receipts WHERE environment_namespace=${cfg.namespace}`)
      .toHaveLength(5);
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await sql.end();
    try {
      if (created) await admin`DROP DATABASE ${admin(db)}`;
    } finally {
      await admin.end();
    }
  }
});
