import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as create } from "../app/api/chat/create/route";
import { POST as update } from "../app/api/chat/update/route";
import { createSchema, noticeHash, sha, testNotice, updateSchema } from "../lib/chat/contract";
import { chatCopy, copyRevision, copySha256 } from "../lib/chat/copy";
import { settings } from "../lib/chat/gate";
import { handler } from "../lib/chat/handler";
import { checkLimit, testLimits, type Limits } from "../lib/chat/limits";
import { allowListEvent } from "../lib/monitoring/scrub";

const origin = "http://127.0.0.1:3196";
const secret = randomBytes(32).toString("hex");
const data = {
  messageId: randomUUID(), need: "A site", name: "Synthetic Tester", mobile: "9876543210",
  noticeVersionId: testNotice.id, noticeSha256: noticeHash, copyRevision, copySha256,
  startConfirmed: true, contactAgreement: true,
};
let host = 0;
function request(body: BodyInit = JSON.stringify(data), headers: Record<string, string> = {}, path = "") {
  return new Request(origin + "/api/chat/create" + path, {
    method: "POST", headers: { origin, "content-type": "application/json; charset=UTF-8",
      "x-nf-client-connection-ip": "192.0.2." + (++host), ...headers }, body,
  });
}
beforeEach(() => {
  for (const key of ["NETLIFY", "VERCEL", "RESEND_API_KEY", "LEAD_DESTINATION_EMAIL",
    "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "SENTRY_DSN"]) vi.stubEnv(key, undefined);
  vi.stubEnv("NEXT_PUBLIC_SITE_ENV", "test");
  vi.stubEnv("CHAT_ENABLED", "1");
  vi.stubEnv("CHAT_ORIGIN", origin);
  vi.stubEnv("RATE_LIMIT_HASH_SECRET", secret);
  vi.stubEnv("DATABASE_URL", "postgres://postgres@127.0.0.1:5432/ycn_chat_b_test");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("guided chat boundaries", () => {
  it("pins the entire static script including the lost confirmation amendment", () => {
    expect(sha(JSON.stringify(chatCopy))).toBe(copySha256);
    expect(chatCopy.errors.acceptedWithoutToken).toContain("We have your number");
  });

  it("requires exact mobile, explicit agreement, bounded nonempty text and no extras", () => {
    expect(createSchema.parse(data).mobile).toBe(data.mobile);
    for (const mobile of ["5876543210", "+91" + data.mobile, "9876543210 ", "987654321०",
      "98765-4321", "9876543210\n", "98765432101", 9876543210]) {
      expect(createSchema.safeParse({ ...data, mobile }).success).toBe(false);
    }
    for (const change of [{ startConfirmed: false }, { contactAgreement: false }, { leadId: "x" },
      { need: "x".repeat(1001) }, { need: "\u200b" }, { name: "A" }, { name: "A\nB" },
      { messageId: "x" }, { name: "\ud800" }]) {
      expect(createSchema.safeParse({ ...data, ...change }).success).toBe(false);
    }
    expect(createSchema.safeParse({ ...data, need: "🌍".repeat(1000) }).success).toBe(true);
  });

  it("accepts one answer per update and a separate email agreement", () => {
    const message = { messageId: randomUUID(), expectedRevision: 2 };
    const email = { step: "email", email: " User@EXAMPLE.invalid " };
    expect(updateSchema.parse({ ...message, ...email, emailAgreement: true }))
      .toMatchObject({ email: "user@example.invalid" });
    for (const change of [email, { ...email, email: "bad", emailAgreement: true },
      { step: "more", skip: true, note: "two" }, { step: "more", note: " " },
      { step: "more", note: "Valid", token: "test" }, { step: "arbitrary" },
      { step: "business", business: "a".repeat(161) }, { step: "method", method: "sms" }]) {
      expect(updateSchema.safeParse({ ...message, ...change }).success).toBe(false);
    }
  });

  it.each([["CHAT_ENABLED", undefined], ["CHAT_ENABLED", "0"], ["NETLIFY", "true"],
    ["NEXT_PUBLIC_SITE_ENV", "preview"], ["NEXT_PUBLIC_SITE_ENV", "production"],
    ["DATABASE_URL", "postgres://postgres@127.0.0.1:5432/ycn_chat_b_test?host=other"],
    ["RESEND_API_KEY", "synthetic"], ["RATE_LIMIT_HASH_SECRET", "short"]])
  ("blocks both routes with %s overridden", async (key, value) => {
    vi.stubEnv(key!, value);
    for (const post of [create, update]) {
      const response = await post(request());
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("rejects untrusted origins, method, query, uploads, oversize and invalid byte streams before DB", async () => {
    const db = vi.fn(() => { throw Error("unexpected database access"); });
    const post = handler("create", db);
    const cases: [Request, number][] = [
      [new Request(origin), 405], [request("{}", { origin: origin + "/" }), 403],
      [request("{}", { origin: "null" }), 403], [request("{}", { "sec-fetch-site": "same-site" }), 403],
      [request("{}", {}, "?private=1"), 400], [request("{}", { "content-encoding": "gzip" }), 415],
      [request("{}", { "content-type": "text/plain" }), 415],
      [request("{}", { "content-type": "application/json;charset=latin1" }), 415],
      [request("{}", { "content-length": "16385" }), 413], [request("🌍".repeat(4097)), 413],
      [request(" ".repeat(16384)), 400], [request(new Uint8Array([255])), 400],
      [request("not JSON"), 400], [request("{}", { "x-nf-client-connection-ip": "" }), 503],
    ];
    const missing = request();
    missing.headers.delete("origin");
    cases.push([missing, 403]);
    for (const [input, status] of cases) {
      const response = await post(input);
      expect(response.status).toBe(status);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    const trapped = await post(request(JSON.stringify({ ...data, honeypot: "bot" })));
    expect(await trapped.json()).toEqual({ accepted: false });
    expect(db).not.toHaveBeenCalled();
  });

  it("returns bounded errors and throttles before DB lookup", async () => {
    const db = vi.fn(() => { throw Error(data.mobile + " " + secret); });
    const post = handler("create", db);
    const input = request();
    for (let i = 0; i < 5; i++) {
      const result = await post(input.clone());
      expect(result.status).toBe(503);
      expect(await result.json()).toEqual({ error: "CHAT_UNAVAILABLE" });
    }
    const rejected = await post(input);
    expect(rejected.status).toBe(429);
    expect(Number(rejected.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(db).toHaveBeenCalledTimes(5);
  });

  it("limits both update windows before token or DB work, using a keyed /64", async () => {
    vi.useFakeTimers();
    const limits = testLimits();
    const seen = vi.spyOn(limits, "hourly");
    const a = request("{}", { "x-nf-client-connection-ip": "2001:db8::1" });
    const b = request("{}", { "x-nf-client-connection-ip": "2001:db8::2" });
    const check = (req: Request) => checkLimit(req, "update", secret, limits);
    for (let i = 0; i < 15; i++) expect(await check(a)).toBe(0);
    expect(await check(b)).toBe(600);
    expect(seen.mock.calls[0][0]).toMatch(/^[a-f0-9]{64}$/);
    expect(seen.mock.calls[0][0]).toBe(seen.mock.calls[15][0]);
    // Both buckets count every attempt, including the rejected 16th one.
    const other = request();
    for (let i = 0; i < 15; i++) expect(await check(other)).toBe(0);
    vi.advanceTimersByTime(600000);
    for (let i = 0; i < 15; i++) {
      expect(await check(b)).toBe(0);
      expect(await check(other)).toBe(0);
    }
    vi.advanceTimersByTime(600000);
    for (let i = 0; i < 9; i++) expect(await check(a)).toBe(0);
    expect(await check(a)).toBe(2400);
    for (let i = 0; i < 10; i++) expect(await check(other)).toBe(0);
    expect(await check(other)).toBe(2400);
    expect(await checkLimit(a, "create", secret, limits)).toBe(0);
  });

  it("fails closed on timeouts, backend errors, malformed responses and missing trusted IP", async () => {
    vi.useFakeTimers();
    const input = request();
    const result = { limit: 5, remaining: 4, reset: Date.now() + 5000, success: true };
    const check = (create: Limits["create"]) => checkLimit(input, "create", secret, { ...testLimits(), create });
    await expect(check(async () => ({ ...result, reason: "timeout" }))).rejects.toMatchObject({ status: 503 });
    await expect(check(async () => ({ ...result, remaining: -1 }))).rejects.toMatchObject({ status: 503 });
    await expect(check(async () => { throw Error("private"); })).rejects.toMatchObject({ status: 503 });
    const stalled = expect(check(() => new Promise(() => {}))).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(3001);
    await stalled;
    input.headers.delete("x-nf-client-connection-ip");
    input.headers.set("x-forwarded-for", "192.0.2.1");
    await expect(check(testLimits().create)).rejects.toMatchObject({ status: 503 });
    expect(settings().origin).toBe(origin);
  });

  it.each(["/api/chat/create", "/api/chat/update"])("keeps only fixed diagnostics for %s", route => {
    const event = { tags: { route, stage: "chat_notice", private: secret }, request: data,
      extra: { token: secret }, exception: { values: [{ type: "Private", value: data.mobile }] } };
    expect(allowListEvent(event)).toEqual({ tags: { route, stage: "chat_notice" } });
  });
});
