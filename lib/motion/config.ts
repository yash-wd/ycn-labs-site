// Both public build switches must be on for the motion layer.
export function isMotionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_MOTION_ENABLED === "true";
}

export function isCinematicEnabled(): boolean {
  return isMotionEnabled() && process.env.NEXT_PUBLIC_MOTION_CINEMATIC === "true";
}

const calmRoutes = new Set(["/contact", "/start", "/privacy", "/terms"]);

export function isCalmRoute(pathname: string) {
  return calmRoutes.has(pathname);
}
