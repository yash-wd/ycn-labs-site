import React from "react";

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
