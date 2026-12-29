import { ScrollTrigger } from "gsap/ScrollTrigger";
import { founderClearance, founderTop } from "./founder-fit";

// One progress value for every demo, even across a rotation. The reading
// timer must never play this transform independently of the scroll position.
export function followShowroom(stage: HTMLElement, desktop: boolean, signal: AbortSignal) {
  // An inherited custom property here invalidates the entire contents of
  // six interactive demos on each frame in WebKit. Only their shells move.
  const panels = stage.querySelectorAll<HTMLElement>(':scope > [role="tabpanel"]');
  const lift = desktop ? 100 : 60;
  const zoom = desktop ? .2 : .1;
  let preserve = stage.getBoundingClientRect().top < innerHeight;
  const paint = ({ progress }: ScrollTrigger) => {
    if (preserve) {
      const box = stage.getBoundingClientRect();
      if (box.top < innerHeight && box.bottom > 0) return;
      preserve = false;
    }
    const remaining = 1 - progress;
    const transform = remaining
      ? `translate3d(0,${lift * remaining}px,0) scale(${1 - zoom * remaining})`
      : "none";
    panels.forEach(panel => { panel.style.transform = transform; });
  };
  const motion = ScrollTrigger.create({
    trigger: stage, start: "top 85%", end: "center center",
    onRefresh: paint, onUpdate: paint,
  });
  // Progress can stay at zero when scrolling back beyond the stage.
  if (preserve) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        paint(motion);
        observer.disconnect();
      }
    });
    observer.observe(stage);
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  }
  signal.addEventListener("abort", () => {
    panels.forEach(panel => panel.style.removeProperty("transform"));
  }, { once: true });
}

// Derive the whole stack from the current position. Reversing an unfinished
// animation reuses its current frame instead of restarting at an endpoint.
export function repeatCards(group: HTMLElement, cards: HTMLElement[], desktop: boolean,
  signal: AbortSignal, initial: number) {
  const stage = group.parentElement!.parentElement!;
  let held = desktop && founderTop(stage) !== null;
  // Already painted cards must survive initial refreshes, including the
  // refresh after installation of the process spacer. Resume on reversal.
  let mounting = true;
  queueMicrotask(() => {
    previousY = scrollY;
    mounting = false;
  });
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
    const focused = cards.findIndex(card => card.matches(":focus-visible, :has(:focus-visible)"));
    const next = Math.max(count, initial, focused + 1);
    if (next === shown && !instant) return;
    cards.forEach((card, i) => {
      const visible = i < next;
      card.toggleAttribute("data-lit-note", i === next - 1 && i >= initial);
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
    if (!mounting && !refresh && y < previousY) initial = 0;
    const count = held
      ? (trigger.progress > 0 ? Math.min(3, Math.floor(trigger.progress * 3) + 1) : 0)
      : thresholds.filter(top => y >= top).length;
    const jump = Math.abs(y - previousY) >= innerHeight * .75 || Math.abs(count - shown) > 1;
    previousY = y;
    setCount(count, refresh || jump);
  }
  const create = () => ScrollTrigger.create({
    ...(held ? {
      id: "founder", trigger: stage, pin: true,
      // Round the scroll threshold down so a fractional stage origin
      // cannot put its pinned edge just inside the header clearance.
      start: () => Math.floor(stage.getBoundingClientRect().top + scrollY - (founderTop(stage) ?? founderClearance())),
      end: () => "+=" + Math.round(innerHeight * .85),
    } : { trigger: group, start: "top bottom", end: "bottom top" }),
    onRefresh(self) {
      thresholds = cards.map(card => self.start + card.offsetTop - cards[0].offsetTop);
      update(self, true);
    },
    onUpdate: self => update(self),
  });
  let trigger = create();
  function resize() {
    const fits = desktop && founderTop(stage) !== null;
    if (fits === held) return;
    trigger.kill();
    held = fits;
    trigger = create();
    ScrollTrigger.sort();
    ScrollTrigger.refresh();
  }
  ScrollTrigger.addEventListener("refresh", resize);
  group.addEventListener("focusin", () => update(trigger, true), { signal });
  group.addEventListener("focusout", () => queueMicrotask(() => {
    if (!signal.aborted) update(trigger, true);
  }), { signal });
  signal.addEventListener("abort", () => {
    ScrollTrigger.removeEventListener("refresh", resize);
    trigger.kill();
    deadlines.forEach(id => clearTimeout(id));
    deadlines.clear();
    animations.forEach(a => a.cancel());
    animations.clear();
  }, { once: true });
}
