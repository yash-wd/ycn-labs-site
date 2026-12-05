/**
 * Detects whether the application is running in a staging, preview, or unconfigured environment.
 * FAIL-SAFE INVERSION: Returns true (triggering noindex/disallow/503) UNLESS
 * process.env.NEXT_PUBLIC_SITE_ENV === "production".
 * Legacy NEXT_PUBLIC_ENV is ignored so stale fallback env vars never activate production.
 */
export function isStaging(): boolean {
  return process.env.NEXT_PUBLIC_SITE_ENV !== "production";
}
