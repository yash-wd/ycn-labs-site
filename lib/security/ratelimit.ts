import crypto from "crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { extractClientIpKeyMaterial } from "@/lib/contact/client-ip";
import * as serverEnv from "@/lib/env/server";
import { isStaging } from "@/lib/env/staging";

const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const PRODUCTION_UPSTASH_TIMEOUT_MS = 3000;
const RATE_LIMIT_MAX_REQUESTS: Record<"contact" | "newsletter", number> = {
  contact: 5,
  newsletter: 3,
};

export interface RateLimitCheckResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
  unavailable?: boolean;
  errorCategory?: string;
}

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

export function getUpstashRedis(): {
  redis: Redis | null;
  isConfigured: boolean;
  configInvalid?: boolean;
} {
  const isProd = isProductionSiteEnv();
  // S1: Outside production, never initialize or call Upstash (use in-memory rate limit only).
  if (!isProd) {
    return { redis: null, isConfigured: false };
  }

  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!url || !token) {
    if (!warnedMissingRedis && process.env.NODE_ENV !== "production" && !isProd) {
      console.warn(
        "⚠️ [SECURITY WARN] Upstash Redis credentials missing. Falling back to keyed in-memory sliding-window rate limiter."
      );
      warnedMissingRedis = true;
    }
    return { redis: null, isConfigured: false };
  }

  try {
    const parsedUrl = new URL(url);
    if (isProd) {
      if (parsedUrl.protocol !== "https:") {
        return { redis: null, isConfigured: false };
      }
    } else if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      return { redis: null, isConfigured: false };
    }
  } catch {
    return { redis: null, isConfigured: false };
  }

  try {
    serverEnv.getServerEnv();
  } catch (err) {
    if (isProd) {
      return { redis: null, isConfigured: false, configInvalid: true };
    }
    throw err;
  }

  if (!redisClient || redisUrlUsed !== url || redisTokenUsed !== token) {
    redisClient = new Redis({ url, token });
    redisUrlUsed = url;
    redisTokenUsed = token;
    contactRatelimit = null;
    newsletterRatelimit = null;
  }

  return { redis: redisClient, isConfigured: true };
}

function getRatelimiter(type: "contact" | "newsletter"): {
  limiter: Ratelimit | null;
  configInvalid?: boolean;
} {
  const { redis, isConfigured, configInvalid } = getUpstashRedis();
  if (configInvalid) {
    return { limiter: null, configInvalid: true };
  }
  if (!isConfigured || !redis) {
    return { limiter: null };
  }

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
    return { limiter: contactRatelimit };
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
    return { limiter: newsletterRatelimit };
  }
}

function isProductionSiteEnv(): boolean {
  return process.env.NEXT_PUBLIC_SITE_ENV === "production";
}

export function getRateLimitSecret(): string {
  const isProdRuntime =
    process.env.NODE_ENV === "production" || isProductionSiteEnv();
  const minLength = isProdRuntime ? 32 : 16;
  const secret = process.env.RATE_LIMIT_HASH_SECRET?.trim();
  if (secret) {
    if (secret.length < minLength) {
      throw new Error(
        `RATE_LIMIT_HASH_SECRET must be at least ${minLength} characters.`
      );
    }
    return secret;
  }
  if (isProdRuntime) {
    throw new Error(
      "RATE_LIMIT_HASH_SECRET is required in production environment."
    );
  }
  // Deterministic safe fallback for non-production development and unit tests only
  return "ycn-labs-dev-test-only-deterministic-hmac-secret-min32ch";
}

export function hashClientIp(request: Request, secretOverride?: string): string {
  const isProd = isProductionSiteEnv();
  const ipResult = extractClientIpKeyMaterial(request, isProd);
  if (!ipResult.ok) {
    throw new Error(ipResult.errorCategory);
  }

  const secret = secretOverride?.trim() || getRateLimitSecret();
  const minLength =
    !secretOverride && (process.env.NODE_ENV === "production" || isProd)
      ? 32
      : 16;
  if (secret.length < minLength) {
    throw new Error(
      `RATE_LIMIT_HASH_SECRET must be at least ${minLength} characters.`
    );
  }
  return crypto
    .createHmac("sha256", secret)
    .update(ipResult.rateLimitIp)
    .digest("hex");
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

class UpstashLimitTimeoutError extends Error {
  constructor() {
    super("UPSTASH_RATE_LIMIT_TIMEOUT");
  }
}

async function callLimiterWithTimeout(
  limiter: Ratelimit,
  hashedIp: string,
  timeoutMs: number
) {
  const boundedTimeoutMs = Math.min(Math.max(1, timeoutMs), PRODUCTION_UPSTASH_TIMEOUT_MS);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      limiter.limit(hashedIp),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new UpstashLimitTimeoutError());
        }, boundedTimeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function unavailableResult(errorCategory: string): RateLimitCheckResult {
  return {
    success: false,
    limit: 0,
    remaining: 0,
    resetSeconds: 0,
    unavailable: true,
    errorCategory,
  };
}

export async function checkRateLimit(
  request: Request,
  type: "contact" | "newsletter",
  options: { now?: number; timeoutMs?: number } = {}
): Promise<RateLimitCheckResult> {
  const isProd = isProductionSiteEnv();

  // Step 1: Extract and validate client IP (strict x-nf-client-connection-ip in production)
  const ipResult = extractClientIpKeyMaterial(request, isProd);
  if (!ipResult.ok) {
    return unavailableResult(ipResult.errorCategory);
  }

  // Step 2: Require strong HMAC secret (>= 32 chars in production)
  let secret: string;
  try {
    secret = getRateLimitSecret();
  } catch {
    if (isProd) {
      return unavailableResult("RATE_LIMIT_SECRET_UNAVAILABLE");
    }
    throw new Error("RATE_LIMIT_HASH_SECRET configuration invalid.");
  }

  const hashedIp = crypto
    .createHmac("sha256", secret)
    .update(ipResult.rateLimitIp)
    .digest("hex");

  // Step 3: Select rate limiter (zero in-memory fallback allowed in production)
  const { limiter, configInvalid } = getRatelimiter(type);
  if (configInvalid) {
    return unavailableResult("RATE_LIMIT_CONFIG_INVALID");
  }
  if (!limiter) {
    if (isProd) {
      return unavailableResult("RATE_LIMIT_BACKEND_MISSING");
    }
    return checkInMemoryRateLimit(hashedIp, type, options.now ?? Date.now());
  }

  // Step 4: Execute Upstash check with explicit bounded timeout (<= 3 s) & fail closed on timeout/error
  let result: Awaited<ReturnType<Ratelimit["limit"]>>;
  try {
    result = await callLimiterWithTimeout(
      limiter,
      hashedIp,
      options.timeoutMs ?? PRODUCTION_UPSTASH_TIMEOUT_MS
    );
  } catch (err) {
    if (err instanceof UpstashLimitTimeoutError) {
      return unavailableResult("RATE_LIMIT_BACKEND_TIMEOUT");
    }
    if (isProd) {
      return unavailableResult("RATE_LIMIT_BACKEND_ERROR");
    }
    throw err;
  }

  if (result && (result as { reason?: string }).reason === "timeout") {
    return unavailableResult("RATE_LIMIT_BACKEND_TIMEOUT");
  }

  if (
    !result ||
    typeof result.success !== "boolean" ||
    typeof result.limit !== "number" ||
    typeof result.remaining !== "number" ||
    typeof result.reset !== "number" ||
    !Number.isFinite(result.reset)
  ) {
    return unavailableResult("RATE_LIMIT_BACKEND_ERROR");
  }

  const resetSeconds = Math.ceil(Math.max(0, result.reset - Date.now()) / 1000);

  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    resetSeconds,
  };
}
