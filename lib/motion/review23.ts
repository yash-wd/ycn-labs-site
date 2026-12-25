import { ScrollTrigger } from "gsap/ScrollTrigger";

// One progress value for every demo, even across a rotation. The reading
// timer must never play this transform independently of the scroll position.
export function followShowroom(stage: HTMLElement, desktop: boolean, signal: AbortSignal) {
  // An inherited custom property here invalidates the entire contents of
  // six interactive demos on each frame in WebKit. Only their shells move.
  const panels = stage.querySelectorAll<HTMLElement>(':scope > [role="tabpanel"]');
  const lift = desktop ? 100 : 60;
  const zoom = desktop ? .2 : .1;
  let target = 0;
  let progress = 0;
  let frame = 0;
  let travel = 1;
  function paint() {
    const remaining = 1 - progress;
    const transform = remaining
      ? `translate3d(0,${lift * remaining}px,0) scale(${1 - zoom * remaining})`
      : "none";
    panels.forEach(panel => { panel.style.transform = transform; });
  }
  function step() {
    frame = 0;
    const delta = target - progress;
    // Limit the largest rendered dimension to less than one pixel per
    // frame on fine scrolls. Catch up on flings without a long scroll tail.
    const pixels = Math.abs(delta) * travel;
    const limit = Math.max(.96, (pixels - 24) * .28);
    progress = pixels <= limit ? target : progress + Math.sign(delta) * limit / travel;
    paint();
    if (progress !== target) frame = requestAnimationFrame(step);
  }
  function snap(trigger: ScrollTrigger) {
    cancelAnimationFrame(frame);
    frame = 0;
    target = progress = trigger.progress;
    paint();
  }
  ScrollTrigger.create({
    trigger: stage, start: "top 85%", end: "center center",
    onRefresh(self) {
      travel = Math.max(stage.offsetWidth * zoom, stage.offsetHeight * zoom, lift + stage.offsetHeight * zoom / 2);
      snap(self);
    },
    onUpdate(self) {
      // A jump can land just inside the entrance. Never let a pending
      // catch-up continue into the next fine scroll after that jump.
      if (Math.abs(self.progress - target) * (self.end - self.start) > 64) return snap(self);
      target = self.progress;
      if (!frame) frame = requestAnimationFrame(step);
    },
  });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    panels.forEach(panel => panel.style.removeProperty("transform"));
  }, { once: true });
}

// Derive the whole stack from the current position. Reversing an unfinished
// animation reuses its current frame instead of restarting at an endpoint.
export function repeatCards(group: HTMLElement, cards: HTMLElement[], desktop: boolean, signal: AbortSignal) {
  let shown = 0;
  let previousY = scrollY;
  let thresholds: number[] = [];
  const animations = new Map<HTMLElement, Animation>();
  const deadlines = new Map<HTMLElement, number>();
  function settle(card: HTMLElement, visible: boolean) {
    clearTimeout(deadlines.get(card));
    deadlines.delete(card);
    animations.get(card)?.cancel();
    animations.delete(card);
    card.toggleAttribute("data-waiting", !visible);
  }

  function setCount(count: number, instant: boolean) {
    const focused = cards.findIndex(card => card.matches(":focus-within"));
    const next = Math.max(count, focused + 1);
    if (next === shown && !instant) return;
    cards.forEach((card, i) => {
      const visible = i < next;
      card.toggleAttribute("data-lit-note", i === next - 1);
      const current = animations.get(card);
      if (instant) {
        settle(card, visible);
        return;
      }
      if (visible === (i < shown)) return;
      // WebKit can postpone onfinish for several frames under load.
      // Bound the visual state from the crossing, including a reversal.
      clearTimeout(deadlines.get(card));
      deadlines.set(card, window.setTimeout(() => settle(card, visible), 660));
      if (current) {
        current.reverse();
        return;
      }
      card.removeAttribute("data-waiting");
      const move = card.animate([
        { opacity: 0, transform: "perspective(850px) translateY(40px) rotateX(-7deg) scale(.92)" },
        { opacity: 1, transform: "perspective(850px) translateY(0) rotateX(0deg) scale(1)" },
      ], { duration: 650, easing: "cubic-bezier(.2,.7,.22,1)", fill: "both" });
      move.playbackRate = visible ? 1 : -1;
      move.startTime = performance.now() + (visible ? 0 : 650);
      animations.set(card, move);
      move.onfinish = () => {
        if (animations.get(card) !== move) return;
        settle(card, i < shown);
      };
    });
    shown = next;
  }
  function update(trigger: ScrollTrigger, refresh = false) {
    const y = trigger.scroll();
    const count = desktop
      ? (trigger.progress > 0 ? Math.min(3, Math.floor(trigger.progress * 3) + 1) : 0)
      : thresholds.filter(top => y >= top).length;
    const jump = Math.abs(y - previousY) >= innerHeight * .75 || Math.abs(count - shown) > 1;
    previousY = y;
    setCount(count, refresh || jump);
  }
  const stage = group.parentElement!.parentElement!;
  const trigger = ScrollTrigger.create({
    ...(desktop ? {
      id: "founder-review", trigger: stage, pin: true,
      start: () => "top " + Math.min((innerHeight - stage.offsetHeight) / 2 + 24,
        innerHeight - stage.offsetHeight - 12) + "px",
      end: () => "+=" + Math.round(innerHeight * .85),
    } : { trigger: group, start: "top bottom", end: "bottom top" }),
    onRefresh(self) {
      thresholds = cards.map(card => self.start + card.offsetTop - cards[0].offsetTop);
      update(self, true);
    },
    onUpdate: self => update(self),
  });
  group.addEventListener("focusin", () => update(trigger, true), { signal });
  group.addEventListener("focusout", () => queueMicrotask(() => {
    if (!signal.aborted) update(trigger, true);
  }), { signal });
  signal.addEventListener("abort", () => {
    deadlines.forEach(id => clearTimeout(id));
    deadlines.clear();
    animations.forEach(a => a.cancel());
    animations.clear();
  }, { once: true });
}
