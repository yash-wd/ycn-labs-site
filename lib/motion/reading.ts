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
  window.addEventListener("pageshow", () => {
    previous = Math.max(0, window.scrollY);
    show();
  }, { signal });
  window.addEventListener("scroll", () => {
    const y = Math.max(0, window.scrollY);
    const delta = y - previous;
    previous = y;
    // A tap leaves focus on the theme toggle or menu trigger after closing.
    // Only visible keyboard focus and an open menu should hold the bar in place.
    if (y <= 200 || header.querySelector(":focus-visible") || menu?.getAttribute("aria-expanded") === "true") {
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
  let paint = 0;
  let previous = window.scrollY;
  let lastScroll = 0;
  let quickUntil = 0;
  const markJump = () => { quickUntil = performance.now() + 220; };
  window.addEventListener("keydown", markJump, { signal });
  window.addEventListener("hashchange", markJump, { signal });
  root.addEventListener("click", event => {
    if (event.target instanceof Element && event.target.closest('a[href^="#"]')) markJump();
  }, { signal });
  function onScroll(event: Event) {
    const distance = Math.abs(window.scrollY - previous);
    const now = performance.now();
    if (distance >= Math.min(120, innerHeight * .2) ||
        distance > 2.4 * Math.max(16, now - lastScroll)) markJump();
    lastScroll = now;
    previous = window.scrollY;
    clearTimeout(stop);
    clearTimeout(settle);
    clearTimeout(finish);
    cancelAnimationFrame(paint);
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
    // Budget from the scroll event, including layout and timer delays. Allow normal entrances their full
    // duration and row stagger, even if the reader stops scrolling.
    const jump = performance.now() < quickUntil;
    const settleVisible = () => {
      const visible = [...reveals].filter(([el]) => {
        const box = el.getBoundingClientRect();
        // A translated card can be just outside the viewport while its
        // stationary position is already visible.
        const y = new DOMMatrix(getComputedStyle(el).transform).m42;
        return box.bottom - Math.min(0, y) > 0 && box.top - Math.max(0, y) < innerHeight;
      });
      for (const [, tween] of visible) {
        if (tween.progress() < 1 && !tween.isActive()) tween.timeScale(1).play();
      }
      const complete = () => {
        for (const [, tween] of visible) tween.progress(1).pause();
      };
      const remaining = jump ? 200 - (performance.now() - event.timeStamp) : 850;
      if (remaining <= 0) complete();
      else finish = window.setTimeout(complete, remaining);
    };
    // Give the entry frame a chance to paint before advancing a scrubbed
    // frame to rest. Count that paint time against the same jump budget.
    // A full-screen jump can cost hundreds of milliseconds per frame in
    // WebKit. Resolve crossed entrances in the scroll event itself, using
    // ScrollTrigger's cached bounds instead of forcing another layout.
    // Leave scrubbed artwork and cards short of their threshold alone.
    if (jump && distance >= innerHeight * .8) {
      const y = window.scrollY;
      for (const tween of reveals.values()) {
        const trigger = tween.scrollTrigger;
        if (trigger && !trigger.vars.scrub && y >= trigger.start && y < trigger.end) {
          tween.progress(1).pause();
        }
      }
    }
    settle = window.setTimeout(() => {
      paint = requestAnimationFrame(settleVisible);
    }, jump ? 100 : 40);
  }
  window.addEventListener("scroll", onScroll, { passive: true, signal });
  signal.addEventListener("abort", () => {
    clearTimeout(stop);
    clearTimeout(settle);
    clearTimeout(finish);
    cancelAnimationFrame(paint);
    root.removeAttribute("data-reading");
    root.style.removeProperty("--step-progress");
    reveals.clear();
  }, { once: true });
  return reveals;
}
