export const localViewer25 = process.env.NEXT_PUBLIC_PROTO_PREVIEW === "25";
export const localViewer24 = localViewer25 || process.env.NEXT_PUBLIC_PROTO_PREVIEW === "24";
export const localViewer23 = localViewer24 || process.env.NEXT_PUBLIC_PROTO_PREVIEW === "23";
export const localViewer22 = localViewer23 || process.env.NEXT_PUBLIC_PROTO_PREVIEW === "22";

export function preview24() {
  return localViewer24 || new URLSearchParams(location.search).get("rev") === "24";
}

export function preview23() {
  if (localViewer23) return true;
  const revision = new URLSearchParams(location.search).get("rev");
  return revision === "23" || revision === "24";
}

export function preview22() {
  return localViewer22 || preview23() || new URLSearchParams(location.search).get("rev") === "22";
}

// REV22 inherits the REV21 interactions without changing earlier URLs.
export function preview21() {
  return preview22() || new URLSearchParams(location.search).get("rev") === "21";
}

export function returnToTop(controller: AbortController) {
  const { signal } = controller;
  const distance = window.scrollY;
  const review = preview22();
  // A full return on a short page should feel as unhurried as on the homepage.
  const range = review ? Math.max(1, document.documentElement.scrollHeight - innerHeight) : 6 * innerHeight;
  const fraction = Math.min(1, distance / range);
  const duration = review ? 930 + 660 * fraction : 760 + 200 * fraction;
  const start = performance.now();
  let frame = 0;
  const interrupt = () => controller.abort();
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(type, interrupt, { capture: true, passive: true, signal });
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  reduced.addEventListener("change", interrupt, { signal });
  signal.addEventListener("abort", () => cancelAnimationFrame(frame), { once: true });
  const tick = () => {
    const t = Math.min(1, (performance.now() - start) / duration);
    const top = distance * (1 + Math.cos(Math.PI * t)) / 2;
    window.scrollTo({ top, behavior: "instant" });
    if (t < 1) frame = requestAnimationFrame(tick);
    else controller.abort();
  };
  frame = requestAnimationFrame(tick);
}
