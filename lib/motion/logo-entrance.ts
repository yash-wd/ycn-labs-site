import { getImageProps } from "next/image";

// Inlined in the server head, before hydration. Keep this function self-contained.
// Animate the real mark, so there is no clone to hand off or hide on interruption.
function startLogo(lightLogo: string, darkLogo: string) {
  if (location.pathname !== "/") return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches || (document.referrer && new URL(document.referrer).origin === location.origin)
    || performance.getEntriesByType("navigation").some(n => (n as PerformanceNavigationTiming).type === "back_forward")
    || !Element.prototype.animate) return;

  const root = document.documentElement;
  // Mobile engines announce layout and toolbar changes on startup.
  // Compare stable layout widths, not the pre-viewport document size.
  // Reading innerWidth in the document head forces a synchronous layout.
  // Use the first frame as the baseline once the mobile viewport is set.
  let width: number | undefined;
  let activeMark: HTMLElement | undefined;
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
    artwork.addEventListener("load", () => {
      if (firstFrame !== undefined) begin();
    }, { once: true, signal });
    // This script precedes next-themes. Match its "theme" key and dark
    // default so we need not wait for the hydration script to set a class.
    let light = root.classList.contains("light");
    if (!root.matches(".light, .dark")) {
      try { light = localStorage.getItem("theme") === "light"; } catch { /* Storage disabled. */ }
    }
    artwork.src = light ? lightLogo : darkLogo;
    const preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "image";
    preload.href = artwork.src;
    document.head.append(preload);
  }
  // Let the parser finish a frame before reading dimensions. Measuring
  // every parser insertion forces layout while the page is still streaming.
  prepareArtwork();
  function finish() {
    clearTimeout(landing);
    events.abort();
    flight?.cancel();
    delete root.dataset.logoFlight;
    activeMark?.style.removeProperty("--entrance-mark");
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
    width = innerWidth;
    const box = mark.getBoundingClientRect();
    const dx = innerWidth / 2 - box.left - box.width / 2;
    const dy = innerHeight / 2 - box.top - box.height / 2;
    // Keep the phone entrance secondary to the offer, including on wide
    // phones. The resting dimensions still come from the actual header.
    const openingWidth = innerWidth < 730 ? Math.min(innerWidth * .5, 160) : innerWidth * .245;
    const scale = Math.min(openingWidth, innerHeight * .48) / box.width;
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
    activeMark = mark;
    mark.style.setProperty("--entrance-mark", 'url("' + artwork.src + '")');
    root.dataset.logoFlight = "";
    // WebKit can defer the animation's implicit start by another frame
    // after the image load event. Give both layers one explicit origin.
    if (performance.getEntriesByType("paint").length || !("PerformancePaintTiming" in window)) {
      const layers = document.querySelector(".logo-field")?.getAnimations() ?? [];
      const start = performance.now();
      flight.startTime = start;
      for (const layer of layers) layer.startTime = start;
    }
  }
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown", "focusin", "pagehide"]) {
    window.addEventListener(event, finish, { capture: true, passive: true, signal });
  }
  window.addEventListener("resize", () => {
    if (width === undefined || innerWidth === width) return;
    if (!flight && document.readyState === "loading") width = innerWidth;
    else finish();
  }, { signal });
  reduced.addEventListener("change", finish, { signal });
  requestAnimationFrame(function checkFrame() {
    if (signal.aborted || flight) return;
    firstFrame ??= performance.now();
    width ??= innerWidth;
    begin();
    if (!signal.aborted && !flight) requestAnimationFrame(checkFrame);
  });
}

// Resolve the installed image loader on the server. Both preload and
// displayed mark use this same resource, including on a cold visit.
function entranceImage(theme: "light" | "dark") {
  const { props } = getImageProps({
    src: `/brand/ycn-logo-${theme}-transparent-448.png`,
    alt: "", width: 448, height: 349,
  });
  return JSON.stringify(props.src);
}

export const logoEntrance =
  `;(${startLogo.toString()})(${entranceImage("light")},${entranceImage("dark")});`;
