"use client";

import React from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

export interface FormSuccessPanelProps {
  heading: string;
  body: string;
  cardRef?: React.RefObject<HTMLDivElement | null>;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  testId?: string;
  onReset?: () => void;
  resetLabel?: string;
}

export function FormSuccessPanel({
  heading,
  body,
  cardRef,
  headingRef,
  testId,
  onReset,
  resetLabel = "Send another message",
}: FormSuccessPanelProps) {
  return (
    <div
      ref={cardRef}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid={testId}
      className="scroll-mt-24 p-8 sm:p-10 rounded-2xl border border-status-success/30 bg-status-success/5 text-center space-y-4"
    >
      <div className="w-12 h-12 rounded-full bg-status-success/10 text-status-success flex items-center justify-center mx-auto">
        <CheckCircle2 aria-hidden="true" className="w-6 h-6" />
      </div>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-24 text-xl sm:text-2xl font-bold text-[var(--text-primary)] font-display focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-md"
      >
        {heading}
      </h2>
      <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
        {body}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-semibold text-[var(--action-blue)] hover:underline cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
          >
            {resetLabel}
          </button>
        )}
        <Link
          href="/"
          className="min-h-[44px] inline-flex items-center justify-center px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-lg"
        >
          Back to home
        </Link>
      </div>
    </div>
  );
}
