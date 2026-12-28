import { ChatError } from "./contract";

// No production or preview enable path in this stage. Never derive the
// expected origin from the incoming Host or a forwarded header.
export function settings() {
  const url = process.env.DATABASE_URL ?? "";
  const origin = process.env.CHAT_ORIGIN ?? "";
  const secret = process.env.RATE_LIMIT_HASH_SECRET?.trim() ?? "";
  if (process.env.NEXT_PUBLIC_SITE_ENV !== "test" || process.env.CHAT_ENABLED !== "1" ||
      process.env.NETLIFY || process.env.VERCEL ||
      !/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/(?:ycn_chat_b_test|chat_test_[a-f0-9]{32})$/.test(url) ||
      !/^https?:\/\/127\.0\.0\.1:\d+$/.test(origin) || secret.length < 32 ||
      process.env.RESEND_API_KEY || process.env.UPSTASH_REDIS_REST_URL ||
      process.env.UPSTASH_REDIS_REST_TOKEN || process.env.LEAD_DESTINATION_EMAIL ||
      process.env.SENTRY_DSN) throw new ChatError(503, "CHAT_UNAVAILABLE");
  return { url, origin, secret };
}

export type Settings = ReturnType<typeof settings>;

export function assertEnabled(snapshot: Settings) {
  const live = settings();
  if (live.url !== snapshot.url || live.origin !== snapshot.origin || live.secret !== snapshot.secret) {
    throw new ChatError(503, "CHAT_UNAVAILABLE");
  }
}
