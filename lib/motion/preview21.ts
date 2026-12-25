// Read at interaction/mount time. No route rewrite, persistence or server markup.
export function preview21() {
  return new URLSearchParams(location.search).get("rev") === "21";
}

export function returnToTop(controller: AbortController) {
  const { signal } = controller;
  const distance = window.scrollY;
  const duration = 760 + 200 * Math.min(1, distance / (6 * innerHeight));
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
