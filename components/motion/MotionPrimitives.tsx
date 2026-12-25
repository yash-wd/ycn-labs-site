"use client";

import React from "react";
import { isMotionEnabled } from "@/lib/motion/config";

// Animate the intact heading at page level. Both HTML and accessible names
// retain the complete sentence through hydration and reduced-motion changes.
export function MotionHeroWords({ text }: { text: string }) {
  return isMotionEnabled() ? <span data-motion-word>{text}</span> : <>{text}</>;
}

export function MotionPageScope({ children, className }: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={className}>{children}</div>;
}
