"use client";

import React from "react";
import { Check } from "lucide-react";
import type { FormOption } from "@/lib/contact/forms-spec";

interface FormOptionGroupProps {
  name: string;
  type: "radio" | "checkbox";
  legend: string;
  legendId?: string;
  hint: string;
  description?: string;
  options: readonly FormOption[];
  selectedValues: string | readonly string[];
  onChange: (value: string, checked: boolean) => void;
  error?: string;
  errorId?: string;
  firstInputRef?: React.Ref<HTMLInputElement>;
}

/**
 * Native fieldset/legend + radio/checkbox option group (#4 spec §4 & §6).
 * - Visually hidden native input stays focusable; :focus-visible ring renders on the chip label.
 * - Min 44x44px tap targets, >= 8px gap, 1 col < 480px, 2 cols >= 480px (1 col when descriptions exist).
 */
export function FormOptionGroup({
  name,
  type,
  legend,
  legendId,
  hint,
  description,
  options,
  selectedValues,
  onChange,
  error,
  errorId,
  firstInputRef,
}: FormOptionGroupProps) {
  const hasDescriptions = options.some((o) => Boolean(o.description));
  const selectedSet = new Set(
    typeof selectedValues === "string"
      ? selectedValues
        ? [selectedValues]
        : []
      : selectedValues
  );

  return (
    <fieldset
      aria-describedby={error && errorId ? errorId : undefined}
      className="space-y-2.5 border-0 p-0 m-0 scroll-mt-24"
    >
      <legend
        id={legendId}
        tabIndex={legendId ? -1 : undefined}
        className="block text-[14px] font-semibold text-[var(--text-primary)] font-sans leading-snug"
      >
        {legend}{" "}
        <span className="font-normal text-xs text-[var(--text-secondary)]">
          — {hint}
        </span>
      </legend>
      {description && (
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed m-0">
          {description}
        </p>
      )}
      {error && errorId && (
        <p id={errorId} className="text-xs text-status-error m-0" role="alert">
          {error}
        </p>
      )}
      <div
        className={`grid grid-cols-1 ${
          hasDescriptions ? "" : "min-[480px]:grid-cols-2"
        } gap-2`}
      >
        {options.map((opt, idx) => {
          const id = `${name}-${opt.code}`;
          const isChecked = selectedSet.has(opt.code);
          return (
            <label
              key={opt.code}
              htmlFor={id}
              className={`relative min-h-[44px] flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer select-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--focus-ring)] ${
                isChecked
                  ? "border-2 border-[var(--action-blue)] bg-[var(--action-blue)]/8 text-[var(--text-primary)] font-medium"
                  : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] ycn-chip-hover"
              }`}
            >
              <input
                ref={idx === 0 ? firstInputRef : undefined}
                id={id}
                name={name}
                type={type}
                value={opt.code}
                checked={isChecked}
                onChange={(e) => onChange(opt.code, e.target.checked)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`mt-0.5 w-4 h-4 shrink-0 flex items-center justify-center border ${
                  type === "radio" ? "rounded-full" : "rounded"
                } ${
                  isChecked
                    ? "border-[var(--action-blue)] bg-[var(--action-blue)] text-[var(--text-on-action)]"
                    : "border-[var(--border-strong)] bg-transparent"
                }`}
              >
                {isChecked &&
                  (type === "radio" ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  ) : (
                    <Check size={11} strokeWidth={3} />
                  ))}
              </span>
              <span className="flex flex-col min-w-0">
                <span className="text-sm leading-snug break-words">{opt.label}</span>
                {opt.description && (
                  <span className="text-xs font-normal text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {opt.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
