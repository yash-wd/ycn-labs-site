// Inlined in the server head, before hydration. Keep this function self-contained.
// Animate the real mark, so there is no clone to hand off or hide on interruption.
function startLogo() {
  if (location.pathname !== "/") return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || (document.referrer && new URL(document.referrer).origin === location.origin)
    || performance.getEntriesByType("navigation").some(n => (n as PerformanceNavigationTiming).type === "back_forward")
    || !Element.prototype.animate) return;

  const root = document.documentElement;
  // Mobile engines announce layout and toolbar changes on startup.
  // Compare stable layout widths, not the pre-viewport document size.
  let width = innerWidth;
  document.addEventListener("DOMContentLoaded", () => { width = innerWidth; }, { once: true });
  const events = new AbortController();
  const signal = events.signal;
  let flight: Animation | undefined;
  let firstFrame: number | undefined;
  let artwork: HTMLImageElement | undefined;
  // Fetch the full-resolution CSS replacement as soon as the theme is
  // known. In WebKit the second rendering opportunity can be much later.
  function prepareArtwork() {
    if (artwork || signal.aborted) return;
    artwork = new Image();
    artwork.fetchPriority = "high";
    artwork.addEventListener("load", () => {
      if (firstFrame !== undefined) begin();
    }, { once: true, signal });
    artwork.src = "/brand/ycn-logo-" + (root.classList.contains("dark") ? "dark" : "light") + "-transparent-448.png";
    const preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "image";
    preload.href = artwork.src;
    document.head.append(preload);
    theme.disconnect();
  }
  const theme = new MutationObserver(() => {
    if (root.matches(".light, .dark")) prepareArtwork();
  });
  theme.observe(root, { attributes: true, attributeFilter: ["class"] });
  function finish() {
    theme.disconnect();
    events.abort();
    flight?.cancel();
    delete root.dataset.logoFlight;
  }
  function begin() {
    if (signal.aborted || flight) return;
    // Paint Timing is unavailable in some engines. Use the first rendering
    // opportunity there. The deadline applies only before the entrance.
    firstFrame ??= performance.now();
    const paint = performance.getEntriesByName("first-paint")[0]?.startTime
      ?? performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? firstFrame;
    if (performance.now() - paint > 400) return finish();
    const mark = document.getElementById("navbar-logo-image");
    if (mark) prepareArtwork();
    if (!mark || !artwork?.complete || !artwork.naturalWidth || !mark.offsetWidth) {
      requestAnimationFrame(begin);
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
        offset: .60 + t * .32, opacity: 1,
      };
    });
    flight = mark.animate([
      { ...frames[0], offset: 0, opacity: 0 },
      { ...frames[0], offset: .22 },
      ...frames,
      // Land before the backdrop starts revealing the headline at 92%.
      { ...frames[40], offset: 1 },
    ], { duration: 2050, fill: "both" });
    flight.onfinish = finish;
    root.dataset.logoFlight = "";
    // WebKit can defer the animation's implicit start by another frame
    // after the image load event. Give both layers one explicit origin.
    // Before first paint in Paint Timing engines keep their native start.
    if (!("PerformancePaintTiming" in window) || performance.getEntriesByName("first-paint").length) {
      const start = performance.now();
      flight.startTime = start;
      for (const layer of document.querySelector(".logo-field")?.getAnimations() ?? []) {
        layer.startTime = start;
      }
    }
  }
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "focusin", "pagehide"]) {
    window.addEventListener(event, finish, { capture: true, passive: true, signal });
  }
  window.addEventListener("resize", () => {
    if (innerWidth === width) return;
    if (!flight && document.readyState === "loading") width = innerWidth;
    else finish();
  }, { signal });
  reduced.addEventListener("change", finish, { signal });
  requestAnimationFrame(begin);
}

export const logoEntrance = ";(" + startLogo.toString() + ")();";
