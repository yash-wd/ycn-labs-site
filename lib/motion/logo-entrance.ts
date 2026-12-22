// Inlined in the server head, before hydration. Keep this function self-contained.
// Animate the real mark, so there is no clone to hand off or hide on interruption.
function previewLogo() {
  if (location.pathname !== "/" || new URLSearchParams(location.search).get("hero") !== "4") return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || (document.referrer && new URL(document.referrer).origin === location.origin)
    || performance.getEntriesByType("navigation").some(n => (n as PerformanceNavigationTiming).type === "back_forward")
    || !Element.prototype.animate) return;

  const root = document.documentElement;
  const events = new AbortController();
  const signal = events.signal;
  let flight: Animation | undefined;
  let timer = 0;
  function finish() {
    events.abort();
    clearTimeout(timer);
    flight?.cancel();
    delete root.dataset.logoFlight;
  }
  function begin() {
    if (signal.aborted) return;
    const mark = document.getElementById("navbar-logo-image");
    if (!mark) {
      if (document.readyState === "loading") requestAnimationFrame(begin);
      else finish();
      return;
    }
    const box = mark.getBoundingClientRect();
    const dx = innerWidth / 2 - box.left - box.width / 2;
    const dy = innerHeight / 2 - box.top - box.height / 2;
    const scale = Math.min(innerWidth * (innerWidth < 730 ? .5 : .245), innerHeight * .48) / box.width;
    const frames = Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      const u = t * t * (3 - 2 * t);
      const x = dx * (1 - u);
      const y = dy * (1 - u) - Math.sin(u * Math.PI) * innerHeight * .085;
      return {
        transform: "translate3d(" + x + "px," + y + "px,0) scale(" + Math.pow(scale, 1 - u) + ")",
        offset: .42 + t * .46, opacity: 1,
      };
    });
    flight = mark.animate([
      { ...frames[0], offset: 0, opacity: 0 },
      { ...frames[0], offset: .22 },
      ...frames,
      // Land before the backdrop starts revealing the headline at 89%.
      { ...frames[40], offset: 1 },
    ], { duration: 1050, fill: "both" });
    flight.onfinish = finish;
    root.dataset.logoFlight = "";
  }
  root.dataset.heroPreview = "4";
  timer = window.setTimeout(finish, 1270);
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "focusin", "pagehide", "resize"]) {
    window.addEventListener(event, finish, { capture: true, passive: true, signal });
  }
  reduced.addEventListener("change", finish, { signal });
  requestAnimationFrame(begin);
}

export const logoEntrance = ";(" + previewLogo.toString() + ")();";
