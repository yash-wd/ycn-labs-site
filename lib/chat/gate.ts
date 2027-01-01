import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { ChatError, namespace, noticeHash, testNotice } from "./contract";
import { productionNotice } from "./notice";

function unavailable(): never {
  throw new ChatError(503, "CHAT_UNAVAILABLE");
}

function parse(value: string) {
  try {
    return new URL(value);
  } catch {
    return unavailable();
  }
}

function httpsOrigin(value: string) {
  const url = parse(value);
  if (url.protocol !== "https:" || url.origin !== value || url.port === "0" ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(url.hostname) ||
      url.hostname.endsWith(".localhost")) unavailable();
  return url;
}

function productionDatabase(value: string) {
  const db = parse(value);
  if (!["postgres:", "postgresql:"].includes(db.protocol) ||
      !/^(?:[a-z0-9-]+\.)+neon\.tech$/.test(db.hostname) ||
      db.port === "0" || !db.username || !db.password || !/^\/[^/]+$/.test(db.pathname) || db.hash ||
      /[\s\\]/.test(value) || db.searchParams.getAll("sslmode").length !== 1 ||
      !["require", "verify-full"].includes(db.searchParams.get("sslmode") ?? "") ||
      [...db.searchParams.keys()].some(k => !["sslmode", "channel_binding"].includes(k)) ||
      db.searchParams.getAll("channel_binding").length > 1 ||
      (db.searchParams.has("channel_binding") && db.searchParams.get("channel_binding") !== "require")) unavailable();
  // postgres.js maps sslmode=require to encryption without certificate
  // verification. Both the request pool and operator use verified TLS.
  db.searchParams.set("sslmode", "verify-full");
  return db.href;
}

// No request headers or client flags can supply configuration. Provider
// authorization and database identity must be verified at private rehearsal.
export function settings() {
  const env = process.env;
  const mode = process.env.NEXT_PUBLIC_SITE_ENV;
  const url = env.DATABASE_URL ?? "";
  const origin = env.CHAT_ORIGIN ?? "";
  const secret = env.RATE_LIMIT_HASH_SECRET?.trim() ?? "";
  if (env.CHAT_ENABLED !== "1" || env.VERCEL || env.VERCEL_ENV ||
      process.env.NODE_ENV === "development" || secret.length < 32) unavailable();

  if (mode === "test") {
    if (env.NETLIFY || env.CONTEXT ||
        !/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/(?:ycn_chat_b_test|chat_test_[a-f0-9]{32})$/.test(url) ||
        !/^https?:\/\/127\.0\.0\.1:\d+$/.test(origin) || Number(parse(url).port) < 1 || Number(parse(origin).port) < 1 ||
        env.RESEND_API_KEY || env.UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_TOKEN ||
        env.LEAD_DESTINATION_EMAIL || env.SENTRY_DSN) unavailable();
    return { mode, url, origin, secret, namespace,
      notice: { id: testNotice.id, hash: noticeHash, scope: "nonproduction",
        processingBasis: "consent", grantBasis: "consent" } } as const;
  }

  if (mode !== "production" || process.env.NODE_ENV !== "production" ||
      env.CONTEXT !== "production" || env.CHAT_MAIL_ENABLED !== "1") unavailable();
  httpsOrigin(origin);
  const databaseUrl = productionDatabase(url);
  const redisUrl = env.UPSTASH_REDIS_REST_URL ?? "";
  const redisToken = env.UPSTASH_REDIS_REST_TOKEN ?? "";
  const mailKey = env.RESEND_API_KEY ?? "";
  const destination = env.LEAD_DESTINATION_EMAIL ?? "";
  if (!httpsOrigin(redisUrl).hostname.endsWith(".upstash.io") ||
      !/^[A-Za-z0-9_+/=-]{16,}$/.test(redisToken) ||
      !/^re_[A-Za-z0-9_-]{16,}$/.test(mailKey) || !z.email().safeParse(destination).success) unavailable();
  return { mode, url: databaseUrl, origin, secret, namespace: "production:chat:v1", notice: productionNotice(),
    redisUrl, redisToken, mailKey, destination } as const;
}

export type Settings = ReturnType<typeof settings>;

export function assertEnabled(snapshot: Settings) {
  if (!isDeepStrictEqual(settings(), snapshot)) unavailable();
}

// These are the only fields passed to the client island.
export function chatWindow() {
  try {
    const { notice } = settings();
    return { noticeVersionId: notice.id, noticeSha256: notice.hash };
  } catch {
    return null;
  }
}
