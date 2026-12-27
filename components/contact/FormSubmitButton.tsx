"use client";

import React from "react";
import { Loader2, Send } from "lucide-react";
import { FORMS_COPY } from "@/lib/contact/forms-spec";

interface FormSubmitButtonProps {
  isMounted: boolean;
  isSubmitting: boolean;
  isPreviewMode: boolean;
  previewTitle?: string;
  label?: string;
}

/**
 * Submit button with pre-load state (#4 A3 §8):
 * - Before JS hydration (!isMounted): full contrast, spinner + "Loading…", aria-disabled="true", type="button".
 * - Submitting: full contrast (opacity-100), cursor-wait, "Sending your enquiry…".
 * - Preview mode: disabled, opacity-50.
 */
export function FormSubmitButton({
  isMounted,
  isSubmitting,
  isPreviewMode,
  previewTitle,
  label = FORMS_COPY.submitButton,
}: FormSubmitButtonProps) {
  if (!isMounted) {
    return (
      <button
        type="button"
        aria-disabled="true"
        data-testid="form-preload-button"
        className="ycn-form-primary w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[var(--action-blue)] text-[var(--text-on-action)] font-semibold text-sm normal-case tracking-[0.01em] shadow-xs min-h-[44px] cursor-wait"
      >
        <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
        <span>{FORMS_COPY.loadingButton}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="submit"
        disabled={isSubmitting || isPreviewMode}
        aria-disabled={isSubmitting || isPreviewMode}
        title={isPreviewMode ? previewTitle : undefined}
        className={`ycn-form-primary w-full inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[var(--action-blue)] hover:bg-[var(--action-blue-hover)] text-[var(--text-on-action)] font-semibold text-sm normal-case tracking-[0.01em] shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] min-h-[44px] cursor-pointer ${
          isSubmitting
            ? "disabled:opacity-100 disabled:cursor-wait"
            : "disabled:opacity-50 disabled:cursor-not-allowed"
        }`}
      >
        {isSubmitting ? (
          <>
            <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />
            <span>{FORMS_COPY.sendingButton}</span>
          </>
        ) : (
          <>
            <Send aria-hidden="true" className="w-4 h-4" />
            <span>{label}</span>
          </>
        )}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {isSubmitting ? FORMS_COPY.sendingButton : ""}
      </span>
    </>
  );
}
