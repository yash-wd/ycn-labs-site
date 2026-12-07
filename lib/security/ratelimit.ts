import crypto from "crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getServerEnv } from "@/lib/env/server";
import { isStaging } from "@/lib/env/staging";

const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS: Record<"contact" | "newsletter", number> = {
  contact: 5,
  newsletter: 3,
};

let contactRatelimit: Ratelimit | null = null;
let contactRatelimitNs: string | null = null;
let newsletterRatelimit: Ratelimit | null = null;
let newsletterRatelimitNs: string | null = null;
let redisClient: Redis | null = null;
let redisUrlUsed: string | null = null;
let redisTokenUsed: string | null = null;
let warnedMissingRedis = false;

const inMemorySlidingBuckets = new Map<string, number[]>();

export function resetInMemoryRateLimitForTests(): void {
  inMemorySlidingBuckets.clear();
}

function getNamespacePrefix(): string {
  if (process.env.NEXT_PUBLIC_SITE_ENV === "test") {
    return "test";
  }
  return isStaging() ? "staging" : "prod";
}

export function getUpstashRedis(): { redis: Redis | null; isConfigured: boolean } {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    if (!warnedMissingRedis && process.env.NODE_ENV !== "production") {
      console.warn(
        "⚠️ [SECURITY WARN] Upstash Redis credentials missing. Falling back to keyed in-memory sliding-window rate limiter."
      );
      warnedMissingRedis = true;
    }
    return { redis: null, isConfigured: false };
  }

  getServerEnv();

  if (!redisClient || redisUrlUsed !== url || redisTokenUsed !== token) {
    redisClient = new Redis({ url, token });
    redisUrlUsed = url;
    redisTokenUsed = token;
    contactRatelimit = null;
    newsletterRatelimit = null;
  }

  return { redis: redisClient, isConfigured: true };
}

function getRatelimiter(type: "contact" | "newsletter"): Ratelimit | null {
  const { redis, isConfigured } = getUpstashRedis();
  if (!isConfigured || !redis) return null;

  const ns = getNamespacePrefix();
  if (type === "contact") {
    if (!contactRatelimit || contactRatelimitNs !== ns) {
      contactRatelimit = new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(5, "1 h"),
        analytics: false, // Off: Upstash analytics would keep hashed-IP events with no expiry (core-analytics 0.0.10 ignores retention). The site never reads them.
        prefix: `ratelimit:${ns}:contact`,
      });
      contactRatelimitNs = ns;
    }
    return contactRatelimit;
  } else {
    if (!newsletterRatelimit || newsletterRatelimitNs !== ns) {
      newsletterRatelimit = new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(3, "1 h"),
        analytics: false, // Off: Upstash analytics would keep hashed-IP events with no expiry (core-analytics 0.0.10 ignores retention). The site never reads them.
        prefix: `ratelimit:${ns}:newsletter`,
      });
      newsletterRatelimitNs = ns;
    }
    return newsletterRatelimit;
  }
}

export function getRateLimitSecret(): string {
  const secret = process.env.RATE_LIMIT_HASH_SECRET?.trim();
  if (secret) {
    if (secret.length < 16) {
      throw new Error(
        "RATE_LIMIT_HASH_SECRET must be at least 16 characters."
      );
    }
    return secret;
  }
  if (
    process.env.NODE_ENV === "production" ||
    process.env.NEXT_PUBLIC_SITE_ENV === "production"
  ) {
    throw new Error(
      "RATE_LIMIT_HASH_SECRET is required in production environment."
    );
  }
  // Deterministic safe fallback for non-production development and unit tests only
  return "ycn-labs-dev-test-only-deterministic-hmac-secret-min32ch";
}

export function hashClientIp(request: Request, secretOverride?: string): string {
  const rawIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const secret = secretOverride?.trim() || getRateLimitSecret();
  if (secret.length < 16) {
    throw new Error("RATE_LIMIT_HASH_SECRET must be at least 16 characters.");
  }
  return crypto.createHmac("sha256", secret).update(rawIp).digest("hex");
}

function checkInMemoryRateLimit(
  hashedIp: string,
  type: "contact" | "newsletter",
  now: number
): { success: boolean; limit: number; remaining: number; resetSeconds: number } {
  const maxRequests = RATE_LIMIT_MAX_REQUESTS[type];
  const bucketKey = `ratelimit:${getNamespacePrefix()}:${type}:${hashedIp}`;
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  const existing = (inMemorySlidingBuckets.get(bucketKey) ?? []).filter(
    (ts) => ts > cutoff
  );

  if (existing.length >= maxRequests) {
    inMemorySlidingBuckets.set(bucketKey, existing);
    const oldest = existing[0];
    const resetSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    return {
      success: false,
      limit: maxRequests,
      remaining: 0,
      resetSeconds,
    };
  }

  existing.push(now);
  inMemorySlidingBuckets.set(bucketKey, existing);
  return {
    success: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - existing.length),
    resetSeconds: Math.ceil(RATE_LIMIT_WINDOW_MS / 1000),
  };
}

export async function checkRateLimit(
  request: Request,
  type: "contact" | "newsletter",
  options: { now?: number } = {}
): Promise<{ success: boolean; limit: number; remaining: number; resetSeconds: number }> {
  // Always key-hash the IP BEFORE selecting Upstash or the in-memory fallback.
  const hashedIp = hashClientIp(request);
  const limiter = getRatelimiter(type);
  if (!limiter) {
    return checkInMemoryRateLimit(hashedIp, type, options.now ?? Date.now());
  }

  const result = await limiter.limit(hashedIp);

  const resetSeconds = Math.ceil(Math.max(0, result.reset - Date.now()) / 1000);

  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    resetSeconds,
  };
}
