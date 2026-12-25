import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

import { followShowroom } from "./review23";
import { preview21, preview23 } from "./preview21";
import { sectionArrivals } from "./section-arrivals";
import { founderMotion } from "./founder";
import { signalThread } from "./signal-thread";
import { readingPauses } from "./reading";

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
    const sequenced = preview21();
    const founder = sequenced ? "3" : new URLSearchParams(location.search).get("founder");
    const reveals = readingPauses(root, signal);
    const hero = get("#hero-foundation-root");
    const laptop = get('#hero-foundation-root [data-device="laptop"]');
    const phone = get('#hero-foundation-root [data-device="phone"]');

    // The server-rendered entrance runs only until the first scroll or focus.
    const finishEntrance = () => hero.setAttribute("data-entered", "");
    hero.addEventListener("focusin", finishEntrance, { signal });
    if (document.documentElement.dataset.heroPreview === "3" && !scrollY && !hero.matches(":focus-within")) {
      bridgeEntrance(hero, laptop, signal);
    }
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
        desktop ? { x: 40, y: -280, rotation: -8 } : { y: -90 }, 0);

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
        y: 18, opacity: 0, stagger: .085, duration: .72,
        ease: "power2.out", scrollTrigger: entrance(title, "top 80%"),
      });
      reveals.set(title, tween);
      return tween;
    }
    function heading(title: HTMLElement) {
      guard.observe(title);
      const label = title.innerText.replace(/\s+/g, " ");
      SplitText.create(title, {
        type: "lines", mask: "lines", linesClass: "cinematic-heading", autoSplit: true,
        onSplit: split => rise(title, split.lines, label),
      });
    }
    function finishOnFocus(target: HTMLElement, tween: gsap.core.Animation) {
      target.addEventListener("focusin", () => {
        // Detach the trigger without killing the tween mid-fade. Keyboard
        // focus must be able to finish it even on the first painted frame.
        tween.scrollTrigger?.kill(false, true);
        tween.progress(1).pause();
      }, { signal, once: true });
    }

    // A scrolled jump or a resize can skip a threshold. Observe the stationary
    // heading box, never the translated line inside its mask.
    const deadlines = new Map<Element, number>();
    const guard = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const title = entry.target as HTMLElement;
        clearTimeout(deadlines.get(title));
        deadlines.delete(title);
        if (entry.intersectionRatio < .4) continue;
        deadlines.set(title, window.setTimeout(() => {
          deadlines.delete(title);
          reveals.get(title)?.progress(1).pause();
        }, 600));
      }
    }, { threshold: .4 });
    signal.addEventListener("abort", () => {
      guard.disconnect();
      deadlines.forEach(id => clearTimeout(id));
    }, { once: true });

    if (preview23()) {
      followShowroom(get("[data-cinematic-stage]"), desktop, signal);
    } else {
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
        onComplete: () => { panels.forEach(panel => panel.style.removeProperty("clip-path")); },
        scrollTrigger: {
          trigger: get("#showroom"), scrub: true,
          start: () => framePoint(0) - innerHeight * .85,
          end: () => framePoint(.5) - innerHeight * .5,
        },
      });
      // Focusing a demo control must not complete the wipe between down and up.
      reveals.set(get("[data-cinematic-stage]"), wipe);
    }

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
          // Scale away from the slash, keeping the original space on its left.
          gsap.set(number, { display: "inline-block", transformOrigin: "right center" });
          return number;
        });
        let current = -1;
        // Keep all three columns stationary inside the rounded grid. Only
        // the number, emphasis and progress indicator follow the active step.
        function activate(index: number) {
          if (index === current) return;
          current = index;
          steps.forEach((step, i) => {
            const active = index === i || index === -1;
            step.toggleAttribute("data-inactive", !active);
            gsap.killTweensOf([step, numbers[i]]);
            const duration = index === -1 ? 0 : .48;
            gsap.to(step, { opacity: active ? 1 : .62, duration, ease: "power2.out" });
            gsap.to(numbers[i], { scale: i === index ? 1.6 : 1, duration, ease: "power2.out" });
          });
        }
        const update = (self: ScrollTrigger) => {
          if (self.isActive && current === -1) {
            reveals.get(get("#ycnr-process-heading"))?.progress(1).pause();
          }
          const focused = steps.findIndex(step => step.matches(":focus-visible"));
          activate(self.isActive ? (focused < 0 ? Math.min(2, Math.floor(self.progress * 3)) : focused) : -1);
        };
        const stages = gsap.timeline({
          scrollTrigger: {
            id: "cinematic-process", trigger: process, start: "center center", pin: true, scrub: true,
            end: () => "+=" + window.innerHeight,
            onUpdate: update, onToggle: update, invalidateOnRefresh: true,
          },
        });
        stages.from(track, { scaleX: 0, transformOrigin: "left", duration: 1, ease: "none" }, 0)
          .to(dot, { x: () => line.offsetWidth, duration: 1, ease: "none" }, 0);
        steps.forEach((step, i) => {
          step.addEventListener("focus", () => {
            if (step.matches(":focus-visible")) activate(i);
          }, { signal });
          step.addEventListener("blur", () => {
            const pin = stages.scrollTrigger;
            if (pin) activate(pin.isActive ? Math.min(2, Math.floor(pin.progress * 3)) : -1);
          }, { signal });
        });
        signal.addEventListener("abort", () => {
          gsap.killTweensOf([...steps, ...numbers]);
          steps.forEach(step => {
            step.removeAttribute("data-inactive");
            gsap.set(step, { clearProps: "opacity" });
          });
        }, { once: true });
      } else {
        for (const step of steps) {
          const tween = gsap.from(step, {
            x: 18, opacity: 0, duration: .74, ease: "power2.out",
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
      heading(get("#showroom-title"));
      heading(get("#ycnr-build-heading"));
      heading(get("#ycnr-process-heading"));
      const cards = all(".ycnr-offer");
      const offers = get(".ycnr-offers");
      // The final row has only 18px of clearance. Carry the note with
      // its last card throughout the rise, including reverse travel.
      const note = get("#what-we-build .ycnr-understated");
      // Read layout before applying transforms. Stagger only within a row.
      const columns = cards.filter(card => card.offsetTop === cards[0].offsetTop).length;
      cards.forEach((card, index) => {
        const targets = index === cards.length - 1 ? [card, note] : [card];
        const tween = gsap.from(targets, {
          y: 18, opacity: 0, duration: .74, ease: "power2.out",
          delay: (index % columns) * .1,
          scrollTrigger: {
            ...entrance(offers, "top 85%"),
            // Preserve the 80ms rewind before the jump failsafe resumes reading.
            onLeaveBack: self => { self.animation?.timeScale(-.74 / .08).resume(); },
            onEnter: self => { self.animation?.timeScale(1); },
            // Cross the boundary before starting. A fractional WebKit
            // offset can otherwise start the rise on the threshold itself.
            start: () => "clamp(top+=" + (card.offsetTop - cards[0].offsetTop + 1) + " 85%)",
          },
        });
        reveals.set(card, tween);
        finishOnFocus(card, tween);
      });
    });

    setup(() => {
      if (founder === "1" || founder === "2" || founder === "3") {
        const section = get("#why-ycn");
        if (sequenced) sectionArrivals(section, desktop, signal);
        founderMotion(section, founder, desktop, signal);
      } else {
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
              timeline.from(lines, { y: 18, opacity: 0, duration: .72, ease: "power2.out" }, i * .1);
            });
            reveals.set(title, timeline);
            guard.observe(title);
            reveals.set(statement, timeline);
            return timeline;
          },
        });

        const feature = get(".ycnr-trust-feature");
        const notes = get(".ycnr-trust-notes");
        [feature, ...all(".ycnr-trust-notes > div")].forEach((item, index) => {
          const tween = gsap.from(item, {
            y: 12, opacity: .35, duration: .54, delay: index * .1,
            ease: "power2.out", scrollTrigger: entrance(item === feature ? feature : notes, "top 90%"),
          });
          reveals.set(item, tween);
          finishOnFocus(item, tween);
        });
        gsap.fromTo(get(".ycnr-trust-glyph"), { y: -4 }, {
          y: 6, ease: "none",
          scrollTrigger: { trigger: feature, start: "top bottom", end: "bottom top", scrub: true },
        });
      }
      for (const details of root.querySelectorAll<HTMLDetailsElement>(".ycnr-faq-mini details")) {
        animateAnswer(details, signal, sequenced);
      }

      const start = get("#start");
      heading(get("#ycnr-final-heading"));
      const arrival = gsap.from(get("#start > .ycnr-container"), {
        y: 18, opacity: 0, duration: .74, ease: "power2.out",
        scrollTrigger: entrance(start, "top 80%"),
      });
      reveals.set(start, arrival);
      finishOnFocus(start, arrival);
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
          // The caption is only 10px below the phone. Never move it down
          // past its untransformed position, even before pointerleave.
          const dy = target.device === phone ? Math.min(y, 0) : y;
          target.y(100 * dy * target.radius / (norm * target.device.offsetHeight));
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
    }
    let frame = 0;
    function nextGroup() {
      const work = pending.shift();
      if (work) context.add(work);
      if (pending.length) frame = requestAnimationFrame(nextGroup);
      else ScrollTrigger.refresh();
    }
    signalThread(root, phone, desktop, signal, !sequenced && (founder === "2" || founder === "3"));
    // usePageMotion waits for document.fonts.ready. Refresh only once all
    // split lines and the process spacer have their final layout boxes.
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

// Keep native summary activation (including Space and Enter). The answer
// stays in flow during close and can reverse from its current height.
function animateAnswer(details: HTMLDetailsElement, signal: AbortSignal, sequenced: boolean) {
  const summary = details.querySelector("summary")!;
  const answer = details.querySelector("p")!;
  let height: Animation | undefined;
  let fade: Animation | undefined;
  let split: SplitText | undefined;
  const lines: Animation[] = [];
  function clearAnswer() {
    fade?.cancel();
    for (const animation of lines) animation.cancel();
    lines.length = 0;
    split?.revert();
    split = undefined;
  }
  const finish = () => {
    if (details.hasAttribute("data-closing")) details.open = false;
    details.removeAttribute("data-closing");
    height?.cancel();
    clearAnswer();
    details.style.removeProperty("overflow");
  };
  summary.addEventListener("click", event => {
    event.preventDefault();
    const opening = !details.open || details.hasAttribute("data-closing");
    const from = details.getBoundingClientRect().height;
    const opacity = details.open ? Number(getComputedStyle(answer).opacity) : 0;
    height?.cancel();
    clearAnswer();
    details.open = opening;
    const to = details.getBoundingClientRect().height;
    details.open = true;
    details.toggleAttribute("data-closing", !opening);
    details.style.overflow = "clip";
    const timing = { duration: 300, easing: "cubic-bezier(.22,.68,.28,1)", fill: "both" as const };
    height = details.animate({ height: [from + "px", to + "px"] }, timing);
    if (sequenced) {
      // Group the actual rendered lines for the transition only. Restore
      // the native paragraph afterwards so zoom and reflow stay natural.
      split = SplitText.create(answer, { type: "lines", tag: "span", aria: "none" });
      const count = split.lines.length;
      const gap = Math.min(36, 120 / Math.max(1, count - 1));
      split.lines.forEach((line, i) => {
        const order = opening ? i : count - 1 - i;
        lines.push(line.animate([{ opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "translateY(0)" }], {
          ...timing, duration: 300 - (count - 1) * gap, delay: order * gap,
          direction: opening ? "normal" : "reverse",
        }));
      });
    } else {
      fade = answer.animate({
        opacity: [opacity, opening ? 1 : 0],
        transform: ["translateY(" + (1 - opacity) * 8 + "px)", opening ? "translateY(0)" : "translateY(8px)"],
      }, { ...timing, duration: 240 });
    }
    height.onfinish = finish;
  }, { signal });
  signal.addEventListener("abort", finish, { once: true });
}

// Route the one-shot accent through empty space, around the outside of
// the copy on stacked layouts. Never delay the artwork or steal a tap.
function bridgeEntrance(hero: HTMLElement, laptop: HTMLElement, signal: AbortSignal) {
  const accent = hero.querySelector("#hero-title > span:last-child")!.getBoundingClientRect();
  const box = hero.getBoundingClientRect();
  const device = laptop.getBoundingClientRect();
  const y = accent.bottom - box.top + 8;
  const x = accent.left - box.left;
  const turn = box.width - 10;
  const end = device.top - box.top - 10;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const line = document.createElementNS(svg.namespaceURI, "path");
  line.setAttribute("d", device.top > accent.bottom
    ? `M${x},${y} H${turn - 8} q8,0 8,8 V${end - 8} q0,8 -8,8 H${box.width / 2}`
    : `M${x},${y} H${device.left - box.left - 8}`);
  line.setAttribute("pathLength", "1");
  svg.classList.add("hero-bridge");
  svg.setAttribute("aria-hidden", "true");
  svg.append(line);
  hero.append(svg);
  const settle = laptop.parentElement!.animate(
    { scale: [1, 1.012, 1] },
    { delay: 900, duration: 480, easing: "ease-in-out" },
  );
  const done = new AbortController();
  const stop = () => {
    done.abort();
    svg.remove();
    settle.cancel();
  };
  signal.addEventListener("abort", stop, { once: true });
  for (const type of ["scroll", "resize", "focusin"]) {
    window.addEventListener(type, stop, { once: true, signal: done.signal });
  }
  settle.onfinish = stop;
}
