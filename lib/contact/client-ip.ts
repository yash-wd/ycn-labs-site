import { isIP } from "node:net";

export type ProductionClientIpResult =
  | {
      ok: true;
      ip: string;
      rateLimitIp: string;
    }
  | {
      ok: false;
      errorCategory:
        | "RATE_LIMIT_CLIENT_IP_MISSING"
        | "RATE_LIMIT_CLIENT_IP_INVALID";
    };

function expandIpv6ToHextets(ip: string): number[] | null {
  if (isIP(ip) !== 6) {
    return null;
  }

  let normalized = ip.toLowerCase();
  const lastColon = normalized.lastIndexOf(":");
  if (lastColon === -1) {
    return null;
  }

  // Handle trailing IPv4-embedded notation (e.g. ::ffff:203.0.113.5)
  const tail = normalized.slice(lastColon + 1);
  if (tail.includes(".")) {
    if (isIP(tail) !== 4) {
      return null;
    }
    const octets = tail.split(".").map((n) => Number(n));
    if (
      octets.length !== 4 ||
      octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
    ) {
      return null;
    }
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const parts = normalized.split("::");
  if (parts.length > 2) {
    return null;
  }

  const headGroups = parts[0] ? parts[0].split(":") : [];
  const tailGroups = parts.length === 2 && parts[1] ? parts[1].split(":") : [];

  const totalExplicit = headGroups.length + tailGroups.length;
  if (parts.length === 1 && totalExplicit !== 8) {
    return null;
  }
  if (parts.length === 2 && totalExplicit >= 8) {
    return null;
  }

  const missingZeros = parts.length === 2 ? 8 - totalExplicit : 0;
  const fullGroups = [
    ...headGroups,
    ...Array.from({ length: missingZeros }, () => "0"),
    ...tailGroups,
  ];

  if (fullGroups.length !== 8) {
    return null;
  }

  const hextets: number[] = [];
  for (const g of fullGroups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) {
      return null;
    }
    hextets.push(Number.parseInt(g, 16));
  }
  return hextets;
}

/**
 * Validates a single IPv4 or IPv6 address and returns canonical rate-limit key material.
 * For IPv6 clients (Amendment 1 S1), normalizes to the /64 prefix (`xxxx:xxxx:xxxx:xxxx::/64`).
 */
export function normalizeIpForRateLimit(rawIp: string): string | null {
  const trimmed = rawIp.trim();
  if (!trimmed || trimmed.includes(",") || /[\s[\]%]/.test(trimmed)) {
    return null;
  }

  const kind = isIP(trimmed);
  if (kind === 4) {
    return trimmed;
  }

  if (kind === 6) {
    const hextets = expandIpv6ToHextets(trimmed);
    if (!hextets) {
      return null;
    }
    // IPv4-mapped IPv6 (::ffff:a.b.c.d and hex ::ffff:xxxx:yyyy) maps to the embedded IPv4 address (R2/L1)
    if (
      hextets[0] === 0 &&
      hextets[1] === 0 &&
      hextets[2] === 0 &&
      hextets[3] === 0 &&
      hextets[4] === 0 &&
      hextets[5] === 0xffff
    ) {
      const a = (hextets[6] >> 8) & 0xff;
      const b = hextets[6] & 0xff;
      const c = (hextets[7] >> 8) & 0xff;
      const d = hextets[7] & 0xff;
      return `${a}.${b}.${c}.${d}`;
    }
    const prefix = hextets
      .slice(0, 4)
      .map((h) => h.toString(16).padStart(4, "0"))
      .join(":");
    return `${prefix}::/64`;
  }

  return null;
}

/**
 * Trusted production client IP extractor (M13 C4).
 * Reads ONLY Netlify's `x-nf-client-connection-ip`, ignoring `x-forwarded-for`, `x-real-ip`, etc.
 * Fails closed with fixed category codes; never includes header values.
 */
export function extractProductionClientIp(
  request: Request
): ProductionClientIpResult {
  const rawHeader = request.headers.get("x-nf-client-connection-ip");
  if (!rawHeader) {
    return { ok: false, errorCategory: "RATE_LIMIT_CLIENT_IP_MISSING" };
  }

  const trimmed = rawHeader.trim();
  if (!trimmed) {
    return { ok: false, errorCategory: "RATE_LIMIT_CLIENT_IP_MISSING" };
  }

  const rateLimitIp = normalizeIpForRateLimit(trimmed);
  if (!rateLimitIp) {
    return { ok: false, errorCategory: "RATE_LIMIT_CLIENT_IP_INVALID" };
  }

  return { ok: true, ip: trimmed, rateLimitIp };
}

/**
 * Extracts rate-limit IP key material by environment:
 * - Production: strictly `x-nf-client-connection-ip` (fail closed if missing/invalid).
 * - Non-production: preserves legacy header fallback (`x-forwarded-for` -> `x-real-ip` -> `127.0.0.1`),
 *   still applying IPv6 /64 prefix normalization when the chosen value parses as IPv6.
 */
export function extractClientIpKeyMaterial(
  request: Request,
  isProduction: boolean
): ProductionClientIpResult {
  if (isProduction) {
    return extractProductionClientIp(request);
  }

  const fallbackIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "127.0.0.1";

  const normalized = normalizeIpForRateLimit(fallbackIp);
  return {
    ok: true,
    ip: fallbackIp,
    rateLimitIp: normalized ?? fallbackIp,
  };
}
