import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { expect, test, vi } from "vitest";
import { copyRevision, copySha256 } from "../lib/chat/copy";
import { settings } from "../lib/chat/gate";
import { handler } from "../lib/chat/handler";
import * as limits from "../lib/chat/limits";
import { retryAlert } from "../lib/chat/retry";
import { productionFixture, synthetic } from "./chat-synthetic";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));

test("hung chat sends preserve acceptance, require inspected recovery and never replay mail", async () => {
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
    await sql`INSERT INTO privacy_notice_versions
      (notice_version_id, notice_type, status, environment_scope, default_enquiry_basis_code,
       covers_enquiry_processing, content_snapshot, content_sha256, published_at, effective_at,
       owner_approved_by, owner_approved_at)
      VALUES (${synthetic.versionId},'enquiry','published_immutable','production',
        ${synthetic.defaultEnquiryBasisCode},true,${synthetic.text},${synthetic.sha256},
        now(),now(),'Synthetic fixture only',now())`;
    vi.spyOn(limits, "limitsFor").mockReturnValue(limits.testLimits());
    const env = productionFixture();
    const cfg = settings();
    const post = (body: object, token?: string) => {
      const action = token ? "update" : "create";
      return handler(action, () => sql)(new Request(env.CHAT_ORIGIN + "/api/chat/" + action, {
        method: "POST", headers: { origin: env.CHAT_ORIGIN, "content-type": "application/json",
          "x-nf-client-connection-ip": "192.0.2.10", ...(token ? { "x-chat-update": token } : {}) },
        body: JSON.stringify(body),
      }));
    };

    // Ignore abort deliberately. Each send must have its own bounded wait.
    send.mockImplementation(() => new Promise<never>(() => {}));
    const initial = { messageId: randomUUID(), name: "Synthetic", need: "Demo", mobile: "9876543210",
      noticeVersionId: synthetic.versionId, noticeSha256: synthetic.sha256, copyRevision, copySha256,
      startConfirmed: true, contactAgreement: true };
    const response = await post(initial);
    expect(response.status).toBe(201);
    const { updateToken } = await response.json();
    const [row] = await sql`SELECT lead_id, notification_status,
      last_notification_attempt_at::text AS stamp FROM leads`;
    expect(row.notification_status).toBe("unknown");
    expect(row.stamp).toBeTruthy();
    expect((await post(initial)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(1);

    const email = "demo@example.invalid";
    const steps = [{ step: "business", business: "Shop" }, { step: "method", method: "email" },
      { step: "email", email, emailAgreement: true }, { step: "more", skip: true }]
      .map((data, expectedRevision) => ({ ...data, expectedRevision, messageId: randomUUID() }));
    for (const step of steps) expect((await post(step, updateToken)).status).toBe(200);
    const [done] = await sql`SELECT chat_step, chat_completion_status,
      chat_completion_attempted_at::text AS stamp FROM leads WHERE lead_id=${row.lead_id}`;
    expect(done).toMatchObject({ chat_step: "complete", chat_completion_status: "unknown" });
    expect(done.stamp).toBeTruthy();
    expect((await post(steps[3], updateToken)).status).toBe(200);
    expect(send.mock.calls.map(([mail]) => mail.to)).toEqual([
      env.LEAD_DESTINATION_EMAIL, env.LEAD_DESTINATION_EMAIL, email,
    ]);
    for (const [, request] of send.mock.calls) expect(request.signal.aborted).toBe(true);

    send.mockResolvedValue({ data: { id: "accepted" }, error: null });
    for (const [kind, stamp] of [["creation", row.stamp], ["completion", done.stamp]]) {
      const args = [kind, row.lead_id, "unknown", stamp, "--confirmed-not-delivered"];
      expect(await retryAlert(sql, cfg, args)).toBe("sent");
      expect(await retryAlert(sql, cfg, args)).toBeUndefined();
    }
    expect(send.mock.calls.slice(3).map(([mail]) => mail.to)).toEqual([
      env.LEAD_DESTINATION_EMAIL, env.LEAD_DESTINATION_EMAIL,
    ]);
    expect((await sql`SELECT notification_status, chat_completion_status FROM leads`)[0])
      .toMatchObject({ notification_status: "sent", chat_completion_status: "sent" });
  } finally {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    try {
      await sql.end();
      if (created) await admin`DROP DATABASE ${admin(db)}`;
    } finally {
      await admin.end();
    }
  }
});
