import { gsap } from "gsap";

// Opt-in only, inside the homepage's reduced-motion matchMedia context.
// Start from visible HTML. No reveal depends on a later scroll to finish.
export function founderMotion(section: HTMLElement, variant: "1" | "2" | "3", desktop: boolean, signal: AbortSignal) {
  const feature = section.querySelector<HTMLElement>(".ycnr-trust-feature")!;
  const mark = feature.querySelector<HTMLElement>(".ycnr-trust-glyph")!;
  const heading = section.querySelector<HTMLElement>(".ycnr-split-head")!;
  const notes = section.querySelector<HTMLElement>(".ycnr-trust-notes")!;
  section.dataset.founder = variant;

  let frame: SVGSVGElement | undefined;
  let glowTimer: number | undefined;
  function pulse(duration: number) {
    window.clearTimeout(glowTimer);
    feature.setAttribute("data-glow", "");
    glowTimer = window.setTimeout(() => feature.removeAttribute("data-glow"), duration);
  }

  if (variant === "3") {
    // Keep the mark decorative. The existing link supplies keyboard focus.
    feature.addEventListener("click", () => pulse(1200), { signal });
  } else {
    const ns = "http://www.w3.org/2000/svg";
    frame = document.createElementNS(ns, "svg");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("focusable", "false");
    const line = document.createElementNS(ns, "rect");
    line.setAttribute("pathLength", "1");
    line.setAttribute("rx", "12");
    frame.append(line);
    mark.append(frame);
  }

  let sheen: Animation | undefined;
  function sweep() {
    if (variant === "1") return;
    sheen?.cancel();
    sheen = mark.animate({ backgroundPosition: ["100% 0", "0% 0"] },
      { duration: 760, easing: "ease-in-out" });
  }

  // Observe stationary regions separately: on phones the notes can still
  // be below the viewport when the reader first reaches the founder mark.
  let previous = scrollY;
  let jumpedAt = -Infinity;
  function settle() {
    heading.removeAttribute("data-arriving");
    notes.removeAttribute("data-arriving");
  }
  window.addEventListener("scroll", () => {
    if (Math.abs(scrollY - previous) >= innerHeight * .8) {
      jumpedAt = performance.now();
      settle();
    }
    previous = scrollY;
  }, { passive: true, signal });
  notes.addEventListener("focusin", settle, { signal });
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (entry.target === feature) {
        if (variant === "3") pulse(480);
        else feature.setAttribute("data-trace", "");
        sweep();
      } else if (performance.now() - jumpedAt > 250 && !entry.target.matches(":focus-within")) {
        entry.target.setAttribute("data-arriving", "");
      }
    }
  });
  observer.observe(heading);
  observer.observe(feature);
  if (!section.hasAttribute("data-sequence")) observer.observe(notes);

  if (variant !== "1") {
    gsap.fromTo(mark, { y: -8 }, {
      y: 8, ease: "none",
      scrollTrigger: { trigger: feature, start: "top bottom", end: "bottom top", scrub: true },
    });
    if (desktop || variant === "3") {
      feature.addEventListener("pointerenter", event => {
        if (event.pointerType === "touch") return;
        if (variant === "3") feature.setAttribute("data-hovered", "");
        sweep();
      }, { signal });
      feature.addEventListener("pointermove", event => {
        if (event.pointerType === "touch") return;
        const box = feature.getBoundingClientRect();
        const x = 2 * (event.clientX - box.left) / box.width - 1;
        const y = 2 * (event.clientY - box.top) / box.height - 1;
        const angle = Math.min(1, Math.hypot(x, y)) * 6;
        mark.style.rotate = angle ? `${-y} ${x} 0 ${angle}deg` : "none";
      }, { signal });
      const resetPointer = () => {
        feature.removeAttribute("data-hovered");
        mark.style.removeProperty("rotate");
      };
      feature.addEventListener("pointerleave", resetPointer, { signal });
      if (variant === "3") feature.addEventListener("pointercancel", resetPointer, { signal });
    }
  }
  signal.addEventListener("abort", () => {
    observer.disconnect();
    settle();
    sheen?.cancel();
    mark.style.removeProperty("rotate");
    frame?.remove();
    window.clearTimeout(glowTimer);
    feature.removeAttribute("data-glow");
    feature.removeAttribute("data-hovered");
    feature.removeAttribute("data-trace");
    delete section.dataset.founder;
  }, { once: true });
}
