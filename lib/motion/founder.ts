import { gsap } from "gsap";

// Start from visible HTML. No reveal depends on a later scroll to finish.
export function founderMotion(section: HTMLElement, signal: AbortSignal, upcoming: (el: Element) => boolean) {
  const feature = section.querySelector<HTMLElement>(".ycnr-trust-feature")!;
  const mark = feature.querySelector<HTMLElement>(".ycnr-trust-glyph")!;
  const heading = section.querySelector<HTMLElement>(".ycnr-split-head")!;
  section.dataset.founder = "";

  let glowTimer: number | undefined;
  function pulse(duration: number) {
    window.clearTimeout(glowTimer);
    feature.setAttribute("data-glow", "");
    glowTimer = window.setTimeout(() => feature.removeAttribute("data-glow"), duration);
  }

  feature.addEventListener("click", () => pulse(1200), { signal });

  let sheen: Animation | undefined;
  function sweep() {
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
  }
  window.addEventListener("scroll", () => {
    if (Math.abs(scrollY - previous) >= innerHeight * .8) {
      jumpedAt = performance.now();
      settle();
    }
    previous = scrollY;
  }, { passive: true, signal });
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);
      if (entry.target === feature) {
        pulse(480);
        sweep();
      } else if (performance.now() - jumpedAt > 250 && !entry.target.matches(":focus-within")) {
        entry.target.setAttribute("data-arriving", "");
      }
    }
  });
  if (upcoming(heading)) observer.observe(heading);
  observer.observe(feature);

  if (mark.getBoundingClientRect().top >= innerHeight) gsap.fromTo(mark, { y: -8 }, {
    y: 8, ease: "none",
    scrollTrigger: { trigger: feature, start: "top bottom", end: "bottom top", scrub: true },
  });
  feature.addEventListener("pointerenter", event => {
    if (event.pointerType === "touch") return;
    feature.setAttribute("data-hovered", "");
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
  feature.addEventListener("pointercancel", resetPointer, { signal });
  signal.addEventListener("abort", () => {
    observer.disconnect();
    settle();
    sheen?.cancel();
    mark.style.removeProperty("rotate");
    window.clearTimeout(glowTimer);
    feature.removeAttribute("data-glow");
    feature.removeAttribute("data-hovered");
    delete section.dataset.founder;
  }, { once: true });
}
