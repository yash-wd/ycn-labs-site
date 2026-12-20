// Keep the header's own menu timeline and focus handling independent of page motion.
export function trackHeader(signal: AbortSignal) {
  const header = document.getElementById("navbar-root");
  if (!header) return;
  const menu = header.querySelector("#navbar-menu-capsule-button");
  let previous = window.scrollY;
  let travel = 0;
  const show = () => {
    header.removeAttribute("data-scroll-away");
    travel = 0;
  };
  header.setAttribute("data-auto-hide", "");
  header.addEventListener("focusin", show, { signal });
  window.addEventListener("scroll", () => {
    const y = Math.max(0, window.scrollY);
    const delta = y - previous;
    previous = y;
    if (y <= 200 || header.matches(":focus-within") || menu?.getAttribute("aria-expanded") === "true") {
      show();
      return;
    }
    if (delta * travel < 0) travel = 0;
    travel += delta;
    if (travel >= 24) header.setAttribute("data-scroll-away", "");
    if (travel <= -8) show();
  }, { passive: true, signal });
  signal.addEventListener("abort", () => {
    show();
    header.removeAttribute("data-auto-hide");
  }, { once: true });
}

// An entrance may be just below its start threshold when the reader pauses.
// Complete that reveal too, without changing the native scroll position.
export function readingPauses(root: HTMLElement, signal: AbortSignal) {
  const reveals = new Map<HTMLElement, gsap.core.Animation>();
  let stop = 0;
  let settle = 0;
  let finish = 0;
  function onScroll() {
    clearTimeout(stop);
    clearTimeout(settle);
    clearTimeout(finish);
    root.removeAttribute("data-reading");
    stop = window.setTimeout(() => {
      const track = root.querySelector<HTMLElement>(".cinematic-track");
      if (track) {
        // Freeze the progress indicator at the same point without keeping
        // a composited transform on it while the reader is at rest.
        const progress = new DOMMatrix(getComputedStyle(track).transform).a;
        root.style.setProperty("--step-progress", progress * 100 + "%");
      }
      root.setAttribute("data-reading", "");
    }, 440);
    // Give a jump one short quiet interval, then finish every visible
    // entrance by 340ms. Keep the independent numeral rest timer above.
    settle = window.setTimeout(() => {
      const visible = [...reveals].filter(([el]) => {
        const box = el.getBoundingClientRect();
        // A translated card can be just outside the viewport while its
        // stationary position is already visible.
        const y = new DOMMatrix(getComputedStyle(el).transform).m42;
        return box.bottom - Math.min(0, y) > 0 && box.top - Math.max(0, y) < innerHeight;
      });
      for (const [, tween] of visible) {
        if (tween.progress() < 1) tween.timeScale(1).play();
      }
      finish = window.setTimeout(() => {
        for (const [, tween] of visible) tween.progress(1).pause();
      }, 180);
    }, 160);
  }
  window.addEventListener("scroll", onScroll, { passive: true, signal });
  signal.addEventListener("abort", () => {
    clearTimeout(stop);
    clearTimeout(settle);
    clearTimeout(finish);
    root.removeAttribute("data-reading");
    root.style.removeProperty("--step-progress");
    reveals.clear();
  }, { once: true });
  return reveals;
}
