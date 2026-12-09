import React from "react";

/**
 * Shared status badge class for /privacy and /terms.
 * Note (#4 N13): Tailwind's `font-mono` resolves to `Inter` under this project's
 * typography config; retained intentionally so /privacy and /terms share the exact
 * `/terms` badge styling approved in PR #67.
 */
export const LEGAL_STATUS_BADGE_CLASS =
  "inline-block px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] font-mono";

export function LegalStatusBadge({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="note"
      data-testid="legal-draft-status"
      className={LEGAL_STATUS_BADGE_CLASS}
    >
      {children}
    </p>
  );
}
