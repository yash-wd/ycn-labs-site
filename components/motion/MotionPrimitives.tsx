"use client";

import React, { useRef } from "react";
import { isMotionEnabled, isCinematicEnabled } from "@/lib/motion/config";
import { usePageMotion } from "@/lib/motion/use-page-motion";

/**
 * G1: Word-wrapped h1 text for reveal animation when NEXT_PUBLIC_MOTION_ENABLED === "true".
 * Keeps real spaces and zero aria-hidden so screen readers read normally.
 * When motion is disabled, renders plain text identical to baseline.
 */
export function MotionHeroWords({ text }: { text: string }) {
  if (!isMotionEnabled()) {
    return <>{text}</>;
  }

  const words = text.split(" ");
  return (
    <>
      {words.map((word, idx) => (
        <React.Fragment key={`${word}-${idx}`}>
          <span className="inline-block overflow-hidden align-top">
            <span
              data-motion-word
              className="inline-block"
              style={{ "--word-index": idx } as React.CSSProperties}
            >
              {word}
            </span>
          </span>
          {idx < words.length - 1 ? " " : null}
        </React.Fragment>
      ))}
    </>
  );
}

/**
 * Scoped page-motion wrapper for server-rendered pages (What We Solve, About, Contact).
 */
export function MotionPageScope({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // In cinematic mode the shared route layer owns reveals, including on return visits.
  usePageMotion(ref);

  return (
    <div ref={isCinematicEnabled() ? undefined : ref} className={className}>
      {children}
    </div>
  );
}
