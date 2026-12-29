import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { POST as create } from "../app/api/chat/create/route";
import { POST as update } from "../app/api/chat/update/route";
import { assertEnabled, chatWindow, settings } from "../lib/chat/gate";
import { productionNotice } from "../lib/chat/notice";
import { limitsFor } from "../lib/chat/limits";
import { inspectedAttempt } from "../lib/chat/retry";
import { productionFixture, synthetic } from "../scripts/chat-synthetic";

const { redis, limit, send } = vi.hoisted(() => ({
  redis: vi.fn(), limit: vi.fn(), send: vi.fn(),
}));
vi.mock("@upstash/redis", () => ({ Redis: class { constructor() { redis(); } } }));
vi.mock("@upstash/ratelimit", () => ({ Ratelimit: class {
  static slidingWindow = vi.fn();
  limit = limit;
} }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test("requires exactly one explicit chat record, correct scope, matching basis and bytes", () => {
  const other = { ...synthetic, versionId: "forms-only", chat: undefined };
  expect(productionNotice([other, synthetic]).id).toBe(synthetic.versionId);
  for (const rows of [[], [other], [synthetic, synthetic], [synthetic, { ...other, chat: synthetic.chat }],
    [synthetic, { ...synthetic, chat: undefined }], [{ ...synthetic, text: "changed" }],
    [{ ...synthetic, scope: "nonproduction" as const }],
    [{ ...synthetic, defaultEnquiryBasisCode: "consent" as const }]]) {
    expect(() => productionNotice(rows)).toThrow("NOTICE_UNAVAILABLE");
  }
});

test("selects configured production and exposes only the notice pair, rechecking both switches", () => {
  productionFixture();
  const cfg = settings();
  expect(cfg.mode).toBe("production");
  expect(new URL(cfg.url).searchParams.get("sslmode")).toBe("verify-full");
  expect(chatWindow()).toEqual({ noticeVersionId: synthetic.versionId, noticeSha256: synthetic.sha256 });
  for (const key of ["CHAT_ENABLED", "CHAT_MAIL_ENABLED", "LEAD_DESTINATION_EMAIL"]) {
    const original = process.env[key];
    vi.stubEnv(key, key.endsWith("EMAIL") ? "changed@example.invalid" : "0");
    expect(() => assertEnabled(cfg)).toThrow("CHAT_UNAVAILABLE");
    vi.stubEnv(key, original);
  }
  expect(redis).not.toHaveBeenCalled();
});

test("all missing production settings, non-production modes and invalid targets deny both routes", async () => {
  const env = productionFixture();
  const cases: [string, string | undefined][] = [
    ...Object.keys(env).map((key): [string, undefined] => [key, undefined]),
    ...["development", "staging", "preview", "test", "", "Production"].map(
      (mode): [string, string] => ["NEXT_PUBLIC_SITE_ENV", mode]),
    ...["http://site.invalid", "https://x.invalid/", "https://user@x.invalid",
      "https://x.invalid?a", "https://x.invalid#x", "https://127.0.0.1", "null"]
      .map((value): [string, string] => ["CHAT_ORIGIN", value]),
    ["CHAT_ENABLED", "true"], ["CHAT_MAIL_ENABLED", "0"], ["VERCEL_ENV", "preview"],
    ["CONTEXT", "deploy-preview"], ["CONTEXT", "branch-deploy"], ["NODE_ENV", "development"],
    ["UPSTASH_REDIS_REST_URL", "http://fixture.upstash.io"], ["UPSTASH_REDIS_REST_TOKEN", " "],
    ["DATABASE_URL", env.DATABASE_URL + "&host=localhost"], ["DATABASE_URL", "bad"],
    ["DATABASE_URL", env.DATABASE_URL.replace("require", "disable")],
    ["DATABASE_URL", env.DATABASE_URL + "&channel_binding=disable"],
    ["DATABASE_URL", env.DATABASE_URL + "&sslmode=disable"],
    ["DATABASE_URL", env.DATABASE_URL.replace("fixture.neon.tech", "127.0.0.1")],
    ["LEAD_DESTINATION_EMAIL", "bad"], ["RESEND_API_KEY", "bad"], ["RATE_LIMIT_HASH_SECRET", "short"],
  ];
  for (const [key, value] of cases) {
    const original = process.env[key];
    vi.stubEnv(key, value);
    expect(chatWindow(), key).toBeNull();
    for (const post of [create, update]) {
      const response = await post(new Request(env.CHAT_ORIGIN, { method: "POST" }));
      expect(response.status, key).toBe(503);
    }
    vi.stubEnv(key, original);
  }
  expect(redis).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

test("production uses Upstash on both routes and never retries against memory on outage", async () => {
  const env = productionFixture();
  limit.mockRejectedValue(new Error("offline"));
  for (const post of [create, update]) {
    const result = await post(new Request(env.CHAT_ORIGIN, { method: "POST", headers: {
      origin: env.CHAT_ORIGIN, "content-type": "application/json", "x-nf-client-connection-ip": "192.0.2.7",
    }, body: "{}" }));
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ error: "LIMIT_UNAVAILABLE" });
  }
  expect(limit).toHaveBeenCalledTimes(3);
  expect(redis).toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

test("only isolated test uses memory, provider settings or hosted contexts close it", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_ENV", "test");
  vi.stubEnv("CHAT_ENABLED", "1");
  vi.stubEnv("DATABASE_URL", "postgres://postgres@127.0.0.1:5432/ycn_chat_b_test");
  vi.stubEnv("CHAT_ORIGIN", "http://127.0.0.1:3105");
  vi.stubEnv("RATE_LIMIT_HASH_SECRET", randomUUID());
  const cfg = settings();
  expect(cfg.mode).toBe("test");
  expect((await limitsFor(cfg).create("fixture")).success).toBe(true);
  expect(redis).not.toHaveBeenCalled();
  for (const key of ["CONTEXT", "NETLIFY", "VERCEL", "RESEND_API_KEY", "UPSTASH_REDIS_REST_TOKEN"]) {
    vi.stubEnv(key, "preview");
    expect(chatWindow()).toBeNull();
    vi.stubEnv(key, undefined);
  }
});

test("operator must supply one exact event, reference, eligible status, stamp and confirmation", () => {
  const valid = ["creation", "lead_" + randomUUID(), "unknown", "2026-12-28 01:02:03.123456+00",
    "--confirmed-not-delivered"];
  expect(inspectedAttempt(valid).recovery.attempt).toBe(valid[3]);
  for (const [index, value] of [[0, "visitor"], [1, "invalid"], [2, "sending"], [2, "pending"],
    [2, "sent"], [3, ""], [4, "--yes"]] as const) {
    expect(() => inspectedAttempt(valid.with(index, value))).toThrow();
  }
  expect(() => inspectedAttempt(valid.slice(0, 4))).toThrow();
});
