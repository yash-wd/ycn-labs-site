import { repeatCards } from "./review23";
import { preview23 } from "./preview21";
import { ScrollTrigger } from "gsap/ScrollTrigger";

// Each row has its own viewport boundary. A jump or a tall screen can
// cross more than one boundary at once, so serialize the starts too.
export function sectionArrivals(section: HTMLElement, desktop: boolean, signal: AbortSignal) {
  const group = section.querySelector<HTMLElement>(".ycnr-trust-notes")!;
  const cards = Array.from(group.children) as HTMLElement[];
  const faq = section.querySelector<HTMLElement>(".ycnr-faq-mini")!;
  const questions = Array.from(faq.querySelectorAll("details"));
  section.setAttribute("data-sequence", "");
  const playing = new Map<Element, Animation>();
  function play(el: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
    const animation = el.animate(frames, timing);
    playing.set(el, animation);
    animation.onfinish = () => playing.delete(el);
  }

  if (preview23()) repeatCards(group, cards, desktop, signal);
  else once();

  function once() {
    const depth = section.dataset.review === "22";
    const held = depth && desktop;
    // Even when one jump crosses all three points, settle within a second.
    const gap = depth ? 120 : 285;
    let next = 0;
    let through = -1;
    let last = -Infinity;
    let timer = 0;
    function arrive() {
      timer = 0;
      if (next > through) return;
      const delay = last + gap - performance.now();
      if (delay > 0) {
        timer = window.setTimeout(arrive, Math.ceil(delay));
        return;
      }
      const card = cards[next++];
      last = performance.now();
      cards[next - 2]?.removeAttribute("data-lit-note");
      card.removeAttribute("data-waiting");
      card.setAttribute("data-lit-note", "");
      play(card, depth ? [
        { opacity: 0, transform: "perspective(850px) translateY(40px) rotateX(-7deg) scale(.92)" },
        { opacity: 1, transform: "perspective(850px) translateY(0) rotateX(0deg) scale(1)" },
      ] : [
        { transform: "translateY(32px) scale(.96)", clipPath: "inset(0 0 100% 0 round 12px)" },
        { transform: "translateY(0) scale(1)", clipPath: "inset(0 0 0 0 round 12px)" },
      ], { duration: 650, easing: "cubic-bezier(.2,.7,.22,1)" });
      if (next <= through) timer = window.setTimeout(arrive, gap);
    }
    function revealThrough(index: number) {
      through = Math.max(through, index);
      if (!timer) arrive();
    }

    // Do not cover already visible text if hydration happens after scrolling.
    for (const card of cards) {
      if (card.getBoundingClientRect().top >= innerHeight) card.setAttribute("data-waiting", "");
    }
    let rows: IntersectionObserver | undefined;
    if (held) {
      // Pin only the introduction and cards. FAQ expansion must remain in flow.
      const stage = group.parentElement!.parentElement!;
      const advance = (trigger: ScrollTrigger) => {
        if (trigger.progress > 0) revealThrough(Math.min(2, Math.floor(trigger.progress * 3)));
      };
      ScrollTrigger.create({
        id: "founder-review", trigger: stage, pin: true,
        // On short screens keep the cards in view even if the heading is above them.
        start: () => "top " + Math.min((innerHeight - stage.offsetHeight) / 2 + 24,
          innerHeight - stage.offsetHeight - 12) + "px",
        end: () => "+=" + Math.round(innerHeight * .85),
        onUpdate: advance, onRefresh: advance,
      });
    } else {
      rows = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting && entry.boundingClientRect.bottom > 0) continue;
          rows?.unobserve(entry.target);
          revealThrough(cards.indexOf(entry.target as HTMLElement));
        }
      }, { rootMargin: desktop ? "0px 0px -32px" : "0px" });
      for (const card of cards) rows.observe(card);
    }
    group.addEventListener("focusin", event => {
      const focused = cards.findIndex(card => card.contains(event.target as Node));
      if (focused < 0) return;
      // Keyboard access takes precedence over any outstanding stagger.
      while (next <= focused) {
        cards[next - 1]?.removeAttribute("data-lit-note");
        const card = cards[next++];
        rows?.unobserve(card);
        card.removeAttribute("data-waiting");
        card.setAttribute("data-lit-note", "");
      }
      playing.get(cards[focused])?.finish();
    }, { signal });
    signal.addEventListener("abort", () => {
      rows?.disconnect();
      clearTimeout(timer);
    }, { once: true });
  }

  const questionsInView = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    questionsInView.disconnect();
    questions.forEach((item, i) => {
      if (item.matches(":focus-within") || item.open) return;
      play(item, [{ opacity: 0, translate: "0 12px" }, { opacity: 1, translate: "0 0" }],
        { duration: 360, delay: i * 80, easing: "ease-out", fill: "backwards" });
    });
  });
  questionsInView.observe(faq);

  faq.addEventListener("focusin", event => {
    const item = (event.target as Element).closest("details");
    if (item) playing.get(item)?.finish();
  }, { signal });
  signal.addEventListener("abort", () => {
    questionsInView.disconnect();
    playing.forEach(animation => animation.cancel());
    for (const card of cards) {
      card.removeAttribute("data-waiting");
      card.removeAttribute("data-lit-note");
    }
    section.removeAttribute("data-sequence");
  }, { once: true });
}
