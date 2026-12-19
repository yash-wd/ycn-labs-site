/**
 * Build-time motion switch (DECISION-070, Spec R2).
 * Unset or "false" = zero page-reveal motion; pages render identically to baseline.
 * Set NEXT_PUBLIC_MOTION_ENABLED="true" for review builds and launch.
 */
export function isMotionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_MOTION_ENABLED === "true";
}

export function isCinematicEnabled(): boolean {
  return isMotionEnabled() && process.env.NEXT_PUBLIC_MOTION_CINEMATIC === "true";
}
