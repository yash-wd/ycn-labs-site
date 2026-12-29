import { createHmac } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { extractProductionClientIp } from "../contact/client-ip";
import { ChatError, namespace } from "./contract";
import type { Settings } from "./gate";

type Result = Pick<Awaited<ReturnType<Ratelimit["limit"]>>, "limit" | "remaining" | "reset" | "success" | "reason">;
type Check = (key: string) => Promise<Result>;
export type Limits = { create: Check; hourly: Check; burst: Check };

export function upstashLimits(redis: Redis, scope: string): Limits {
  function bucket(name: string, count: number, period: "1 h" | "10 m") {
    const limiter = new Ratelimit({
      redis, prefix: "ratelimit:" + scope + ":" + name, analytics: false,
      timeout: 3000, limiter: Ratelimit.slidingWindow(count, period),
    });
    return (key: string) => limiter.limit(key);
  }
  return {
    create: bucket("chat_create", 5, "1 h"),
    hourly: bucket("chat_update", 40, "1 h"),
    burst: bucket("chat_update_short", 15, "10 m"),
  };
}

// Explicit synthetic loopback adapter. Never selected on provider failures.
export function testLimits(): Limits {
  function window(limit: number, duration: number): Check {
    const data = new Map<string, number[]>();
    return async key => {
      const now = Date.now();
      const hits = (data.get(key) ?? []).filter(t => t > now - duration);
      if (!data.has(key) && data.size >= 4096) {
        for (const [id, times] of data) if (times[times.length - 1] <= now - duration) data.delete(id);
        if (data.size >= 4096) throw new Error("LIMIT_UNAVAILABLE");
      }
      const success = hits.length < limit;
      if (success) hits.push(now);
      data.set(key, hits);
      return { success, limit, remaining: limit - hits.length, reset: hits[0] + duration };
    };
  }
  return { create: window(5, 3600000), hourly: window(40, 3600000), burst: window(15, 600000) };
}

let local: Limits | undefined;
export function limitsFor(cfg: Settings): Limits {
  if (cfg.mode === "test") return local ??= testLimits();
  const redis = new Redis({ url: cfg.redisUrl, token: cfg.redisToken, retry: false });
  return upstashLimits(redis, cfg.namespace);
}

export async function checkLimit(
  request: Request, operation: "create" | "update", secret: string, limits: Limits, scope = namespace
) {
  const ip = extractProductionClientIp(request);
  const unavailable = new ChatError(503, "LIMIT_UNAVAILABLE");
  if (!ip.ok || secret.trim().length < 32) throw unavailable;
  const key = createHmac("sha256", secret).update(scope + ":ip:" + ip.rateLimitIp).digest("hex");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const checks = operation === "create" ? [limits.create] : [limits.hourly, limits.burst];
    const results = await Promise.race([
      Promise.all(checks.map(check => check(key))),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(unavailable), 3000);
      }),
    ]);
    const expected = operation === "create" ? [5] : [40, 15];
    let retry = 0;
    for (const [i, result] of results.entries()) {
      if (!result || typeof result.success !== "boolean" ||
          (result.reason !== undefined && (result.success ||
            (result.reason !== "cacheBlock" && result.reason !== "denyList"))) ||
          result.limit !== expected[i] || !Number.isInteger(result.remaining) ||
          result.remaining < 0 || result.remaining > result.limit ||
          !Number.isSafeInteger(result.reset) || result.reset <= 0) throw unavailable;
      if (!result.success) retry = Math.max(retry, 1, Math.ceil((result.reset - Date.now()) / 1000));
    }
    return retry;
  } catch {
    throw unavailable;
  } finally {
    clearTimeout(timer);
  }
}
