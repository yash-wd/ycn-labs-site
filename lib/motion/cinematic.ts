import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

export function mountCinematic(root: HTMLElement) {
  const media = gsap.matchMedia();
  media.add({
    motion: "(prefers-reduced-motion: no-preference)",
    desktop: "(min-width: 1024px) and (pointer: fine)",
  }, context => {
    if (!context.conditions?.motion) return;
    const desktop = context.conditions.desktop;
    const events = new AbortController();
    const { signal } = events;
    const get = (selector: string) => root.querySelector<HTMLElement>(selector)!;
    const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
    const hero = get("#hero-foundation-root");
    const depth = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true },
    });
    depth.to(get('[data-device="laptop"]'), desktop ? { y: -68, scale: .96, rotation: -1.5 } : { y: -20 }, 0)
      .to(get('[data-device="phone"]'), desktop ? { y: -112, scale: .94, rotation: 2.5 } : { y: -38 }, 0)
      .to(get("#hero-title"), desktop ? { y: 52, opacity: .35 } : { y: 22 }, 0);

    // Scrub to a clamped endpoint so a jump to the footer finishes every reveal.
    function reveal(trigger: HTMLElement, targets: HTMLElement[], from: gsap.TweenVars, offset = 0) {
      const tween = gsap.from(targets, {
        ...from, ease: "power2.out",
        scrollTrigger: { trigger, start: "clamp(top " + (96 - offset) + "%)", end: "clamp(top 60%)", scrub: true },
      });
      trigger.addEventListener("focusin", () => {
        tween.scrollTrigger?.kill(false);
        tween.progress(1);
      }, { signal, once: true });
    }
    function lines(title: HTMLElement) {
      SplitText.create(title, {
        type: "lines", mask: "lines", autoSplit: true,
        onSplit(split) {
          return gsap.from(split.lines, {
            yPercent: 105, stagger: .12, ease: "power3.out",
            scrollTrigger: { trigger: title, start: "clamp(top 98%)", end: "clamp(top 73%)", scrub: true },
          });
        },
      });
    }
    lines(get("#showroom-title"));
    const panel = get('#showroom [role="tabpanel"]:not([hidden])');
    reveal(panel, [panel], { clipPath: "inset(0 0 95% 0)", scale: 1.06 });

    for (const [index, card] of all(".ycnr-offer").entries()) {
      reveal(card, [card], {
        y: 48, clipPath: "inset(0 0 90% 0)",
        ease: desktop ? ["power3.out", "power2.out", "power1.out"][index % 3] : "power2.out",
      }, desktop ? (index % 3) * 5 : 0);
    }

    const process = get("#how-it-works");
    const grid = get(".ycnr-numbergrid");
    const steps = all(".ycnr-numbergrid > li");
    const line = document.createElement("div");
    line.className = "cinematic-line";
    line.setAttribute("aria-hidden", "true");
    grid.before(line);
    const activate = (index: number) => steps.forEach((step, i) => {
      step.toggleAttribute("data-dim", index >= 0 && index !== i);
    });
    steps.forEach((step, i) => {
      step.tabIndex = 0;
      step.addEventListener("focus", () => activate(i), { signal });
      if (!desktop) reveal(step, [step], { y: 24, opacity: .65 });
    });
    gsap.from(line, {
      scaleX: 0, transformOrigin: "left", ease: "none",
      scrollTrigger: desktop ? {
        trigger: process, start: "center center", pin: true, scrub: true,
        end: () => "+=" + window.innerHeight * 1.8,
        onUpdate: self => activate(self.isActive ? Math.floor(self.progress * steps.length) : -1),
        onLeave: () => activate(-1), onLeaveBack: () => activate(-1),
      } : { trigger: grid, start: "top 85%", end: "clamp(bottom 65%)", scrub: true },
    });

    // Layer primary text over a secondary copy. Only the overlay opacity changes.
    const statement = get("#why-ycn .ycnr-split-head");
    const words = SplitText.create([get("#ycnr-trust-heading"), get("#why-ycn .ycnr-section-lead")], {
      type: "words", tag: "span", wordsClass: "cinematic-word",
    });
    const fills = words.words.map(word => {
      const fill = document.createElement("span");
      fill.textContent = word.textContent;
      fill.setAttribute("aria-hidden", "true");
      word.append(fill);
      return fill;
    });
    gsap.from(fills, {
      opacity: 0, stagger: .12, duration: .25, ease: "none",
      scrollTrigger: { trigger: statement, start: "top 88%", end: "clamp(bottom 55%)", scrub: true },
    });
    lines(get("#ycnr-final-heading"));
    if (desktop) {
      const button = get(".ycnr-final-actions .ycnr-cta-primary");
      const x = gsap.quickTo(button, "x", { duration: .25, ease: "power2.out" });
      const y = gsap.quickTo(button, "y", { duration: .25, ease: "power2.out" });
      const reset = () => { x(0); y(0); };
      button.addEventListener("pointermove", e => {
        if (button.matches(":focus-visible")) return;
        const box = button.getBoundingClientRect();
        x(gsap.utils.clamp(-5, 5, (e.clientX - box.left - box.width / 2) * .09));
        y(gsap.utils.clamp(-5, 5, (e.clientY - box.top - box.height / 2) * .2));
      }, { signal });
      button.addEventListener("pointerleave", reset, { signal });
      button.addEventListener("focus", reset, { signal });
    }
    ScrollTrigger.create({
      trigger: hero, start: "bottom top",
      onEnter: () => hero.setAttribute("data-past", ""),
    });
    return () => {
      hero.removeAttribute("data-past");
      events.abort();
      line.remove();
      activate(-1);
      steps.forEach(step => step.removeAttribute("tabindex"));
    };
  }, root);
  return () => media.revert();
}
