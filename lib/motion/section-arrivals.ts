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

  let next = 0;
  let through = -1;
  let last = -Infinity;
  let timer = 0;
  function arrive() {
    timer = 0;
    if (next > through) return;
    const delay = last + 285 - performance.now();
    if (delay > 0) {
      timer = window.setTimeout(arrive, Math.ceil(delay));
      return;
    }
    const card = cards[next++];
    last = performance.now();
    cards[next - 2]?.removeAttribute("data-lit-note");
    card.removeAttribute("data-waiting");
    card.setAttribute("data-lit-note", "");
    play(card, [
      { transform: "translateY(32px) scale(.96)", clipPath: "inset(0 0 100% 0 round 12px)" },
      { transform: "translateY(0) scale(1)", clipPath: "inset(0 0 0 0 round 12px)" },
    ], { duration: 650, easing: "cubic-bezier(.2,.7,.22,1)" });
    if (next <= through) timer = window.setTimeout(arrive, 285);
  }
  const rows = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting && entry.boundingClientRect.bottom > 0) continue;
      rows.unobserve(entry.target);
      through = Math.max(through, cards.indexOf(entry.target as HTMLElement));
    }
    if (!timer) arrive();
  }, { rootMargin: desktop ? "0px 0px -32px" : "0px" });

  // Do not cover already visible text if hydration happens after scrolling.
  for (const card of cards) {
    if (card.getBoundingClientRect().top >= innerHeight) card.setAttribute("data-waiting", "");
    rows.observe(card);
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

  group.addEventListener("focusin", event => {
    const focused = cards.findIndex(card => card.contains(event.target as Node));
    if (focused < 0) return;
    // Keyboard access takes precedence over any outstanding stagger.
    while (next <= focused) {
      cards[next - 1]?.removeAttribute("data-lit-note");
      const card = cards[next++];
      rows.unobserve(card);
      card.removeAttribute("data-waiting");
      card.setAttribute("data-lit-note", "");
    }
    playing.get(cards[focused])?.finish();
  }, { signal });
  faq.addEventListener("focusin", event => {
    const item = (event.target as Element).closest("details");
    if (item) playing.get(item)?.finish();
  }, { signal });
  signal.addEventListener("abort", () => {
    rows.disconnect();
    questionsInView.disconnect();
    clearTimeout(timer);
    playing.forEach(animation => animation.cancel());
    for (const card of cards) {
      card.removeAttribute("data-waiting");
      card.removeAttribute("data-lit-note");
    }
    section.removeAttribute("data-sequence");
  }, { once: true });
}
