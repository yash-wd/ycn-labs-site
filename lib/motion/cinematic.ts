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
    const laptop = get('#hero-foundation-root [data-device="laptop"]');
    const phone = get('#hero-foundation-root [data-device="phone"]');
    const copy = get("#hero-title").parentElement!;

    // The server-rendered entrance runs only until the first scroll or focus.
    const finishEntrance = () => hero.setAttribute("data-entered", "");
    hero.addEventListener("focusin", finishEntrance, { signal });
    const depth = gsap.timeline({
      defaults: { duration: 1, ease: "none" },
      scrollTrigger: {
        trigger: hero, start: "top top", end: "bottom top", scrub: true,
        onUpdate: self => {
          if (self.progress > 0) finishEntrance();
          hero.toggleAttribute("data-past", self.progress === 1);
        },
      },
    });
    depth.fromTo(laptop, { y: 0, scale: 1 }, desktop ? { y: -90, scale: .9 } : { y: -35 }, 0)
      .fromTo(phone, { x: 0, y: 0, rotation: 0, scale: 1 },
        desktop ? { x: 40, y: -280, rotation: -8 } : { y: -90 }, 0)
      .to(copy, { y: desktop ? -140 : -50, opacity: 0, duration: .6 }, 0);

    // Resolve above-the-fold jumps immediately; otherwise play the timed entrance.
    function entrance(trigger: HTMLElement, start: string): ScrollTrigger.Vars {
      return {
        trigger, start: "clamp(" + start + ")", end: "clamp(bottom top)",
        toggleActions: "play complete none reverse",
      };
    }
    function rise(title: HTMLElement, lines: Element[], label: string) {
      // SplitText uses textContent, which omits spaces at explicit line breaks.
      title.setAttribute("aria-label", label);
      return gsap.from(lines, {
        yPercent: 110, stagger: .09, duration: title.id === "ycnr-final-heading" ? .9 : .8,
        ease: "power3.out", scrollTrigger: entrance(title, "top 80%"),
      });
    }
    function heading(title: HTMLElement) {
      const label = title.innerText.replace(/\s+/g, " ");
      SplitText.create(title, {
        type: "lines", mask: "lines", autoSplit: true,
        onSplit: split => rise(title, split.lines, label),
      });
    }
    function finishOnFocus(target: HTMLElement, tween: gsap.core.Animation) {
      target.addEventListener("focusin", () => {
        tween.scrollTrigger?.kill(false);
        tween.progress(1).pause();
      }, { signal, once: true });
    }

    heading(get("#showroom-title"));
    // The transformed frame moves by 100px. Measure from its stationary
    // layout position and share the same progress across all showroom tabs.
    const panels = all('#showroom [role="tabpanel"]');
    function framePoint(fraction: number) {
      const panel = panels.find(el => !el.hidden)!;
      let point = panel.offsetHeight * fraction;
      for (let el: HTMLElement | null = panel; el; el = el.offsetParent as HTMLElement | null) {
        point += el.offsetTop + (el.offsetParent?.clientTop ?? 0);
      }
      return point;
    }
    const wipe = gsap.fromTo(panels, {
      y: desktop ? 100 : 60, scale: desktop ? .8 : .9, clipPath: "inset(14% 10% round 24px)",
    }, {
      y: 0, scale: 1, clipPath: "inset(0% 0% round 0px)", ease: "none",
      scrollTrigger: {
        trigger: get("#showroom"), scrub: true,
        start: () => framePoint(0) - innerHeight * .85,
        end: () => framePoint(.5) - innerHeight * .5,
      },
    });
    panels.forEach(panel => finishOnFocus(panel, wipe));

    const process = get("#how-it-works");
    const grid = get(".ycnr-numbergrid");
    const steps = all(".ycnr-numbergrid > li");
    const line = document.createElement("div");
    line.className = "cinematic-line";
    line.setAttribute("aria-hidden", "true");

    // Give mobile browsers a paint opportunity between groups of layout reads.
    // Register delayed animations in this same matchMedia context for teardown.
    const pending: Array<() => void> = [];
    const setup = (work: () => void) => {
      if (desktop) work();
      else pending.push(work);
    };

    setup(() => {
      heading(get("#ycnr-build-heading"));
      const cards = all(".ycnr-offer");
      const offers = get(".ycnr-offers");
      // Offset measurements ignore transforms, even when the grid changes columns.
      cards.forEach((card, index) => {
        const tween = gsap.from(card, {
          y: desktop ? 96 : 64, opacity: 0, scale: desktop ? .94 : 1,
          rotationX: desktop ? 12 : 0, duration: desktop ? .9 : .7, ease: "power3.out",
          delay: desktop ? (index % 3) * .12 : (index % 2) * .1,
          scrollTrigger: {
            ...entrance(offers, "top 82%"),
            start: () => "clamp(top+=" + (card.offsetTop - cards[0].offsetTop) + " 82%)",
          },
        });
        finishOnFocus(card, tween);
      });
    });

    setup(() => {
      heading(get("#ycnr-process-heading"));
      grid.before(line);
      steps.forEach(step => { step.tabIndex = 0; });
      if (desktop) {
        const stages = gsap.timeline({
          scrollTrigger: {
            id: "cinematic-process", trigger: process, start: "center center", pin: true, scrub: true,
            end: () => "+=" + window.innerHeight * 1.8,
          },
        });
        stages.from(line, { scaleX: 0, transformOrigin: "left", duration: 1, ease: "none" }, 0);
        const upcoming = { opacity: .25, x: 48, scale: .94 };
        const active = { opacity: 1, x: 0, scale: 1 };
        const transition = { duration: .12, ease: "power2.inOut" };
        steps.forEach((step, i) => {
          const number = SplitText.create(step.querySelector("span")!, {
            type: "words", tag: "span", aria: "none",
          }).words[0];
          gsap.set(number, { display: "inline-block", transformOrigin: "center" });
          const enter = i / steps.length - .06;
          const leave = (i + 1) / steps.length - .06;
          if (i === 0) {
            gsap.set(number, { scale: 1.35 });
          } else {
            stages.fromTo(step, upcoming, { ...active, ...transition }, enter)
              .to(number, { scale: 1.35, ...transition }, enter);
          }
          if (i < steps.length - 1) {
            stages.to(step, { ...upcoming, x: -32, ...transition }, leave)
              .to(number, { scale: 1, ...transition }, leave);
          }
        });
      } else {
        for (const step of steps) {
          finishOnFocus(step, gsap.from(step, {
            x: 56, opacity: 0, duration: .7, ease: "power3.out",
            scrollTrigger: entrance(step, "top 82%"),
          }));
        }
        gsap.from(line, {
          scaleX: 0, transformOrigin: "left", ease: "none",
          scrollTrigger: { trigger: grid, start: "top 85%", end: "clamp(bottom 65%)", scrub: true },
        });
      }
    });

    setup(() => {
      const statement = get("#why-ycn .ycnr-split-head");
      const title = get("#ycnr-trust-heading");
      const label = title.innerText.replace(/\s+/g, " ");
      const lead = get("#why-ycn .ycnr-section-lead");
      // Split once so the line masks and word transforms never replace one another.
      let wordTween: gsap.core.Tween | undefined;
      SplitText.create([title, lead], {
        type: "lines,words", mask: "lines", wordsClass: "cinematic-word", tag: "span",
        linesClass: "cinematic-row", autoSplit: true,
        onSplit(split) {
          const lines = split.lines.filter(el => title.contains(el));
          const headingTween = rise(title, lines, label);
          const words = split.words.map(word => {
            const inner = document.createElement("span");
            inner.textContent = word.textContent;
            word.replaceChildren(inner);
            return inner;
          });
          wordTween = gsap.from(words, {
            opacity: .15, y: 10, stagger: .1, duration: .2, ease: "none",
            scrollTrigger: { trigger: statement, start: "top 80%", end: "center 45%", scrub: true },
          });
          return headingTween;
        },
        onRevert: () => wordTween?.revert(),
      });

      heading(get("#ycnr-final-heading"));
    });

    if (desktop) {
      const button = get(".ycnr-final-actions .ycnr-cta-primary");
      const x = gsap.quickTo(button, "x", { duration: .25, ease: "power2.out" });
      const y = gsap.quickTo(button, "y", { duration: .25, ease: "power2.out" });
      const reset = () => { x(0); y(0); };
      button.addEventListener("pointermove", e => {
        if (button.matches(":focus-visible")) return;
        const box = button.getBoundingClientRect();
        const dx = (e.clientX - box.left - box.width / 2) * .22;
        const dy = (e.clientY - box.top - box.height / 2) * .4;
        const divisor = Math.max(1, Math.hypot(dx, dy) / 14);
        x(dx / divisor);
        y(dy / divisor);
      }, { signal });
      button.addEventListener("pointerleave", reset, { signal });
      button.addEventListener("focus", reset, { signal });

      for (const section of all(":scope > section")) {
        const inner = section.firstElementChild as HTMLElement;
        gsap.to(inner, {
          y: -80, opacity: .5, ease: "none",
          scrollTrigger: {
            trigger: section, scrub: true,
            start: section === process
              ? () => ScrollTrigger.getById("cinematic-process")!.end
              : section.id === "showroom" ? () => framePoint(.5) - innerHeight * .5 : "top top",
            end: section === process ? () => "+=" + process.offsetHeight : "bottom top",
          },
        });
      }
    }
    let frame = 0;
    function nextGroup() {
      const work = pending.shift();
      if (work) context.add(work);
      if (pending.length) frame = requestAnimationFrame(nextGroup);
    }
    if (desktop) ScrollTrigger.refresh();
    else frame = requestAnimationFrame(nextGroup);
    return () => {
      cancelAnimationFrame(frame);
      hero.removeAttribute("data-past");
      hero.removeAttribute("data-entered");
      events.abort();
      line.remove();
      steps.forEach(step => step.removeAttribute("tabindex"));
    };
  }, root);
  return () => media.revert();
}
