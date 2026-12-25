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
  let landing: number | undefined;
  // Fetch the full-resolution CSS replacement as soon as the theme is
  // known. In WebKit the second rendering opportunity can be much later.
  function prepareArtwork() {
    if (artwork || signal.aborted) return;
    artwork = new Image();
    artwork.fetchPriority = "high";
    artwork.addEventListener("load", begin, { once: true, signal });
    // This script precedes next-themes. Match its "theme" key and dark
    // default so we need not wait for the hydration script to set a class.
    let light = root.classList.contains("light");
    if (!root.matches(".light, .dark")) {
      try { light = localStorage.getItem("theme") === "light"; } catch { /* Storage disabled. */ }
    }
    artwork.src = "/brand/ycn-logo-" + (light ? "light" : "dark") + "-transparent-448.png";
    const preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "image";
    preload.href = artwork.src;
    document.head.append(preload);
  }
  // The parser and the image can finish in either order. Start at the
  // first opportunity when both are ready, before hydration can delay a frame.
  const parser = new MutationObserver(begin);
  parser.observe(root, { childList: true, subtree: true });
  prepareArtwork();
  function finish() {
    parser.disconnect();
    clearTimeout(landing);
    events.abort();
    flight?.cancel();
    delete root.dataset.logoFlight;
  }
  function begin() {
    if (signal.aborted || flight) return;
    // Paint Timing is unavailable in some engines. Use the first rendering
    // opportunity there. The deadline applies only before the entrance.
    const now = performance.now();
    const paint = performance.getEntriesByName("first-paint")[0]?.startTime
      ?? performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? firstFrame;
    if (paint !== undefined && now - paint > 400) return finish();
    const mark = document.getElementById("navbar-logo-image");
    if (!mark || !artwork?.complete || !artwork.naturalWidth || !mark.offsetWidth) return;
    parser.disconnect();
    width = innerWidth;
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
    // Some engines queue finish events for a later frame. Release the
    // backdrop at the completed endpoint even if that event is still queued.
    landing = window.setTimeout(() => {
      if (flight?.playState === "finished") finish();
    }, 2050);
    root.dataset.logoFlight = "";
    // WebKit can defer the animation's implicit start by another frame
    // after the image load event. Give both layers one explicit origin.
    const layers = document.querySelector(".logo-field")?.getAnimations() ?? [];
    const start = performance.now();
    flight.startTime = start;
    for (const layer of layers) layer.startTime = start;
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
  requestAnimationFrame(function checkFrame() {
    if (signal.aborted || flight) return;
    firstFrame ??= performance.now();
    begin();
    if (!signal.aborted && !flight) requestAnimationFrame(checkFrame);
  });
}

export const logoEntrance = ";(" + startLogo.toString() + ")();";
