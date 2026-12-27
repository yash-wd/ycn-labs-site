import { repeatCards } from "./scroll-sequences";
export function sectionArrivals(section: HTMLElement, desktop: boolean, signal: AbortSignal,
  upcoming: (el: Element) => boolean) {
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

  repeatCards(group, cards, desktop, signal, cards.filter(card => !upcoming(card)).length);
  const pending = questions.filter(upcoming);

  const questionsInView = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    questionsInView.disconnect();
    pending.forEach((item, i) => {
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
