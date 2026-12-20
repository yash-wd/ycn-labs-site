import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

import { signalThread } from "./signal-thread";
import { trackHeader, readingPauses } from "./reading";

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
    trackHeader(signal);
    const reveals = readingPauses(root, signal);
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
    depth.fromTo(laptop, { y: 0, scale: 1 }, desktop ? { y: -90, scale: .9, rotationX: 6 } : { y: -35 }, 0)
      .fromTo(phone, { x: 0, y: 0, rotation: 0, scale: 1 },
        desktop ? { x: 40, y: -280, rotation: -8 } : { y: -90 }, 0)
      .to(copy, { y: desktop ? -140 : -50, duration: .6 }, 0);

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
      const tween = gsap.from(lines, {
        yPercent: 110, stagger: .09, duration: .65,
        ease: "power3.out", scrollTrigger: entrance(title, "top 80%"),
      });
      reveals.set(title, tween);
      return tween;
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
        const column = index % 3;
        const tween = gsap.from(card, {
          x: desktop ? (column - 1) * 70 : index % 2 ? 24 : -24,
          rotation: desktop ? (column - 1) * 3 : 0,
          y: desktop ? (column === 1 ? 90 : 0) : 64, opacity: 0,
          duration: desktop ? .8 : .7, ease: "power3.out",
          delay: desktop ? column * .11 : (index % 2) * .1,
          scrollTrigger: {
            ...entrance(offers, "top 82%"),
            // Rewind above the threshold before a reading pause can settle the row.
            onLeaveBack: self => { self.animation?.timeScale(-5).resume(); },
            onEnter: self => { self.animation?.timeScale(1); },
            start: () => "clamp(top+=" + (card.offsetTop - cards[0].offsetTop) + " 82%)",
          },
        });
        reveals.set(card, tween);
        finishOnFocus(card, tween);
      });
    });

    setup(() => {
      heading(get("#ycnr-process-heading"));
      grid.before(line);
      steps.forEach(step => { step.tabIndex = 0; });
      if (desktop) {
        const dot = document.createElement("span");
        dot.className = "cinematic-dot";
        dot.setAttribute("aria-hidden", "true");
        const track = document.createElement("div");
        track.className = "cinematic-track";
        line.append(track, dot);
        const numbers = steps.map(step => {
          const number = SplitText.create(step.querySelector("span")!, {
            type: "words", tag: "span", aria: "none",
          }).words[0];
          gsap.set(number, { display: "inline-block", transformOrigin: "center" });
          return number;
        });
        let current = -1;
        const clear = "inset(0% 0% 0% 0%)";
        // Stage changes are discrete. Stopping mid-transition leaves one fully active step.
        function activate(index: number) {
          if (index === current) return;
          current = index;
          steps.forEach((step, i) => {
            const active = index === i || index === -1;
            step.toggleAttribute("data-inactive", !active);
            gsap.killTweensOf([step, numbers[i]]);
            if (i === index) {
              if (i === 0) gsap.set(step, { y: 60 });
              if (i === 1) gsap.set(step, { clipPath: "inset(0% 0% 0% 100%)" });
              if (i === 2) gsap.set(step, { scale: .9 });
            }
            const duration = index === -1 ? 0 : .42;
            gsap.to(step, {
              x: active ? 0 : i < index ? -40 : 64, y: 0,
              opacity: active ? 1 : .62, scale: active ? 1 : .92,
              clipPath: clear, duration, ease: "power3.out",
            });
            gsap.to(numbers[i], { scale: i === index ? 1.6 : 1, duration, ease: "power3.out" });
          });
        }
        const update = (self: ScrollTrigger) => {
          const focused = steps.indexOf(document.activeElement as HTMLElement);
          activate(self.isActive ? (focused < 0 ? Math.min(2, Math.floor(self.progress * 3)) : focused) : -1);
        };
        const stages = gsap.timeline({
          scrollTrigger: {
            id: "cinematic-process", trigger: process, start: "center center", pin: true, scrub: true,
            end: () => "+=" + window.innerHeight * 1.8,
            onUpdate: update, onToggle: update, invalidateOnRefresh: true,
          },
        });
        stages.from(track, { scaleX: 0, transformOrigin: "left", duration: 1, ease: "none" }, 0)
          .to(dot, { x: () => line.offsetWidth, duration: 1, ease: "none" }, 0);
        steps.forEach((step, i) => {
          step.addEventListener("focus", () => activate(i), { signal });
          step.addEventListener("blur", () => activate(-1), { signal });
        });
        signal.addEventListener("abort", () => {
          gsap.killTweensOf([...steps, ...numbers]);
          steps.forEach(step => {
            step.removeAttribute("data-inactive");
            gsap.set(step, { clearProps: "transform,opacity,clipPath" });
          });
        }, { once: true });
      } else {
        for (const step of steps) {
          const tween = gsap.from(step, {
            x: 56, opacity: 0, duration: .7, ease: "power3.out",
            scrollTrigger: entrance(step, "top 82%"),
          });
          reveals.set(step, tween);
          finishOnFocus(step, tween);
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
      SplitText.create([title, lead], {
        type: "lines,words", mask: "lines", wordsClass: "cinematic-word", tag: "span",
        linesClass: "cinematic-row", autoSplit: true,
        onSplit(split) {
          title.setAttribute("aria-label", label);
          // Keep the inner text span for the existing visibility and reflow checks.
          for (const word of split.words) {
            const inner = document.createElement("span");
            inner.textContent = word.textContent;
            word.replaceChildren(inner);
          }
          const groups = [title, lead].map(el => split.lines.filter(line => el.contains(line)));
          const timeline = gsap.timeline({ scrollTrigger: entrance(statement, "top 78%") });
          groups.forEach((lines, i) => {
            timeline.from(lines, { yPercent: 110, opacity: 0, duration: .7, ease: "power3.out" }, i * .14);
          });
          reveals.set(statement, timeline);
          return timeline;
        },
      });

      const start = get("#start");
      const finalTitle = get("#ycnr-final-heading");
      const finalLabel = finalTitle.innerText.replace(/\s+/g, " ");
      SplitText.create(finalTitle, {
        type: "lines", mask: "lines", autoSplit: true,
        onSplit(split) {
          finalTitle.setAttribute("aria-label", finalLabel);
          const timeline = gsap.timeline({ scrollTrigger: entrance(start, "top 70%") });
          timeline.fromTo(start, { clipPath: "circle(0% at 50% 60%)" },
            { clipPath: "circle(140% at 50% 60%)", duration: .9, ease: "power3.out" })
            .from(split.lines, { yPercent: 110, duration: .5, stagger: .06, ease: "power3.out" }, .28);
          reveals.set(start, timeline);
          finishOnFocus(start, timeline);
          return timeline;
        },
      });
    });

    if (desktop) {
      const follow = [laptop, phone].map((device, i) => ({
        device, radius: i === 0 ? 10 : 22,
        x: gsap.quickTo(device, "xPercent", { duration: .6, ease: "power2.out" }),
        y: gsap.quickTo(device, "yPercent", { duration: .6, ease: "power2.out" }),
      }));
      hero.addEventListener("pointermove", e => {
        if (e.pointerType === "touch") return;
        const rect = hero.getBoundingClientRect();
        const x = 2 * (e.clientX - rect.left) / rect.width - 1;
        const y = 2 * (e.clientY - rect.top) / rect.height - 1;
        const norm = Math.max(1, Math.hypot(x, y));
        for (const target of follow) {
          target.x(100 * x * target.radius / (norm * target.device.offsetWidth));
          target.y(100 * y * target.radius / (norm * target.device.offsetHeight));
        }
      }, { signal });
      hero.addEventListener("pointerleave", () => {
        follow.forEach(target => { target.x(0); target.y(0); });
      }, { signal });
      for (const card of all(".ycnr-offer")) {
        card.addEventListener("pointermove", e => {
          if (e.pointerType === "touch") return;
          const rect = card.getBoundingClientRect();
          card.style.setProperty("--spot-x", (e.clientX - rect.left) + "px");
          card.style.setProperty("--spot-y", (e.clientY - rect.top) + "px");
          card.setAttribute("data-lit", "");
        }, { signal });
        const resetSpot = () => {
          card.removeAttribute("data-lit");
          card.style.removeProperty("--spot-x");
          card.style.removeProperty("--spot-y");
        };
        card.addEventListener("pointerleave", resetSpot, { signal });
        signal.addEventListener("abort", resetSpot, { once: true });
      }
      const button = get(".ycnr-final-actions .ycnr-cta-primary");
      const x = gsap.quickTo(button, "x", { duration: .25, ease: "power2.out" });
      const y = gsap.quickTo(button, "y", { duration: .25, ease: "power2.out" });
      const reset = () => { x(0); y(0); };
      button.addEventListener("pointermove", e => {
        if (e.pointerType === "touch" || button.matches(":focus-visible")) return;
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
          y: -60, opacity: .7, ease: "none",
          scrollTrigger: {
            trigger: section, scrub: true,
            start: section === process
              ? () => ScrollTrigger.getById("cinematic-process")!.end + process.offsetHeight * .7
              : "70% top",
            end: section === process ? () => "+=" + process.offsetHeight * .3 : "bottom top",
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
    signalThread(root, phone, desktop, signal);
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
