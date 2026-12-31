import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

import { followShowroom } from "./scroll-sequences";
import { sectionArrivals } from "./section-arrivals";
import { founderMotion } from "./founder";
import { signalThread } from "./signal-thread";
import { readingPauses } from "./reading";

gsap.registerPlugin(ScrollTrigger, SplitText);

// Capture the original layout before swapping reservations for pin spacers.
export function paintedTargets(root: HTMLElement) {
  const targets = root.querySelectorAll(
    "h2, .ycnr-split-head, .ycnr-offer, .ycnr-numbergrid > li, #start > .ycnr-container, " +
    ".ycnr-trust-notes > div, .ycnr-faq-mini details, [data-cinematic-stage]"
  );
  return new Set([...targets].filter(el => el.getBoundingClientRect().top < innerHeight));
}

export function mountCinematic(root: HTMLElement, firstPaint?: Set<Element>) {
  const media = gsap.matchMedia();
  media.add({
    motion: "(prefers-reduced-motion: no-preference)",
    desktop: "(min-width: 1024px) and (pointer: fine)",
  }, context => {
    if (!context.conditions?.motion) return;
    const desktop = context.conditions.desktop;
    const painted = firstPaint ?? paintedTargets(root);
    firstPaint = undefined;
    const upcoming = (el: Element) => !painted.has(el) && el.getBoundingClientRect().top >= innerHeight;
    const events = new AbortController();
    const { signal } = events;
    const get = (selector: string) => root.querySelector<HTMLElement>(selector)!;
    const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
    const reveals = readingPauses(root, signal);
    const hero = get("#hero-foundation-root");
    const laptop = get('#hero-foundation-root [data-device="laptop"]');
    const phone = get('#hero-foundation-root [data-device="phone"]');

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
      if (!upcoming(title)) return;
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

    followShowroom(get("[data-cinematic-stage]"), desktop, signal);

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
          if (!upcoming(step)) continue;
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
      const cards = all("#what-we-build .ycnr-offer[data-motion-card]");
      const offers = get(".ycnr-offers");
      const note = get("#what-we-build .ycnr-understated");
      const distance = 56, startScale = 0.95, duration = 650, stagger = 120;
      const pause = 150;
      let settleAt = 0;
      // Measure the untransformed grid. Each card has a reusable top and bottom
      // timeline. Switching edges is safe only when fully settled or offscreen.
      const columns = cards.filter(card => card.offsetTop === cards[0].offsetTop).length;
      const prepare = (card: HTMLElement, sign: number) => gsap.fromTo(card,
        { y: sign * distance, scale: startScale, opacity: 0 },
        { y: 0, scale: 1, opacity: 1, duration: duration / 1000,
          ease: "sine.inOut", paused: true, immediateRender: false });
      const rows = cards.map((card, index) => {
        const above = prepare(card, -1), below = prepare(card, 1);
        let side = 0, value = 1, direction = 0, began = 0, from = 1;
        let heldAt: number | null = null;
        const draw = (edge: number, progress: number) => {
          if (edge === side && value === progress) return;
          const timeline = edge < 0 ? above : below;
          // A reused tween may still have its old time after the other one ran.
          if (edge !== side) timeline.progress(progress === 0 ? 1 : 0);
          timeline.progress(progress);
          value = progress;
          side = edge;
        };
        const settle = () => { direction = 0; if (value !== 1) draw(side, 1); };
        card.addEventListener("focusin", settle, { signal });
        return (top: number, h: number, height: number, delta: number, now: number, count: number) => {
          const edge = top + h / 2 < height / 2 ? -1 : 1;
          const depth = edge < 0 ? top + h : height - top;
          // Renew the hold at each rest. Use displacement, so reversing a
          // short scroll cannot accumulate enough travel to start an exit.
          if (depth <= 0) heldAt = null;
          else if (now >= settleAt && value === 1) {
            direction = 0;
            heldAt = previousY;
          }
          if (card.matches(":focus")) { settle(); return; }
          if (heldAt !== null) {
            if (Math.abs(previousY - heldAt) < height * .2) return;
            heldAt = null;
          }
          // Leave passed cards settled. Only arm a return while the entire
          // untransformed card is still above the viewport. A jump that
          // skips this band must never hide an already visible card.
          if (edge < 0 && depth <= 0) {
            if (delta > 0 || depth < -2 * distance) settle();
            else if (delta < 0) { direction = 0; draw(-1, 0); }
            return;
          }
          if (depth <= 0) { direction = 0; draw(edge, 0); return; }
          // A section jump must expose even the staggered row at the edge immediately.
          if (Math.abs(delta) >= height * .8 || depth >= height * .44 ||
              (value !== 1 && side && side !== edge)) { settle(); return; }
          // Only intersecting layout boxes reach here. At rest, reverse a fade
          // or start a peeking card without waiting for the rest of its row.
          if (now >= settleAt) {
            if (value === 1) { direction = 0; return; }
            if (direction !== 1 || began > settleAt) {
              direction = 1;
              from = value;
              began = settleAt;
            }
          }
          const incoming = delta * edge > 0;
          const rank = index % (count === 1 ? 2 : count);
          const order = (delta || direction * edge) >= 0 ? rank : (count === 1 ? 1 : count - 1) - rank;
          if (delta && (incoming ? value < 1 && (value > 0 || depth >= height * (edge < 0 ? .12 : .09))
                                 : depth <= height * .29 && value > 0)) {
            const next = incoming ? 1 : -1;
            if (direction !== next) {
              direction = next;
              from = value;
              began = now + (order * stagger);
            }
          }
          if (!direction) return;
          const elapsed = Math.max(0, now - began) / duration;
          // A fast flick advances the timeline before the card can reach the reader.
          // Preserve clearance before the existing note becomes visible.
          const nearNote = edge > 0 && index >= cards.length - count;
          const floor = Math.max(0, nearNote ? Math.min(1, (depth / h - .49) / .78)
            : (depth / height - .20) / .24);
          const ceiling = Math.min(1, depth / (height * .16));
          const progress = direction > 0 ? Math.max(value, floor, Math.min(1, from + elapsed))
            : Math.min(value, ceiling, Math.max(depth / (height * .44), from - elapsed));
          draw(edge, progress);
          if (progress === 1 && direction > 0) {
            direction = 0;
            // This can be the final tick before the idle loop sleeps.
            if (now >= settleAt) heldAt = previousY;
          }
        };
      });
      let previousY = scrollY;
      // Scroll events and the GSAP ticker can both render before the same
      // paint. Share its timestamp so the first frame cannot advance twice.
      const frameTime = () => Number(document.timeline.currentTime ?? performance.now());
      const wake = () => {
        settleAt = frameTime() + pause;
        update();
      };
      const update = () => {
        const y = scrollY, height = innerHeight, now = frameTime();
        if (y !== previousY) settleAt = now + pause;
        if (!settleAt) return;
        const origin = offers.getBoundingClientRect().top;
        const first = cards[0].offsetTop;
        const boxes = cards.map(card => [origin + card.offsetTop - first, card.offsetHeight]);
        const count = boxes.filter(([top]) => top === origin).length;
        rows.forEach((render, i) => render(boxes[i][0], boxes[i][1], height, y - previousY, now, count));
        previousY = y;
        // Render the final frame even if a busy browser missed the deadline.
        if (now >= settleAt + duration) settleAt = 0;
      };
      wake();
      window.addEventListener("resize", wake, { signal });
      window.addEventListener("scroll", wake, { signal, passive: true });
      gsap.ticker.add(update);
      signal.addEventListener("abort", () => gsap.ticker.remove(update), { once: true });

      cards.forEach((card, index) => {
        if (!upcoming(card)) return;
        // Keep the original motion on the note independently of the cards.
        if (index === cards.length - 1) {
          const caption = gsap.from(note, {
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
          reveals.set(note, caption);
          finishOnFocus(card, caption);
        }
      });
    });

    setup(() => {
      const section = get("#why-ycn");
      sectionArrivals(section, desktop, signal, upcoming);
      founderMotion(section, signal, upcoming);
      for (const details of root.querySelectorAll<HTMLDetailsElement>(".ycnr-faq-mini details")) {
        animateAnswer(details, signal);
      }

      const start = get("#start");
      heading(get("#ycnr-final-heading"));
      const container = get("#start > .ycnr-container");
      if (!upcoming(container)) return;
      const arrival = gsap.from(container, {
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
    signalThread(root, phone, desktop, signal);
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
function animateAnswer(details: HTMLDetailsElement, signal: AbortSignal) {
  const summary = details.querySelector("summary")!;
  const answer = details.querySelector("p")!;
  let height: Animation | undefined;
  let split: SplitText | undefined;
  const lines: Animation[] = [];
  function clearAnswer() {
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
    height?.cancel();
    clearAnswer();
    details.open = opening;
    const to = details.getBoundingClientRect().height;
    details.open = true;
    details.toggleAttribute("data-closing", !opening);
    details.style.overflow = "clip";
    const timing = { duration: 300, easing: "cubic-bezier(.22,.68,.28,1)", fill: "both" as const };
    height = details.animate({ height: [from + "px", to + "px"] }, timing);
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
    height.onfinish = finish;
  }, { signal });
  signal.addEventListener("abort", finish, { once: true });
}
