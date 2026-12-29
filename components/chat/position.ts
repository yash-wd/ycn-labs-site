// The stack never follows page content. Only the width of the launcher
// changes its centre, for example after a breakpoint or font change.
export function place(root: HTMLElement, dismissed: { current: boolean }) {
  const launch = root.querySelector<HTMLElement>("[data-chat-launch]")!;
  const teaser = root.querySelector<HTMLElement>(".chat-invite")!;
  const arrow = document.querySelector<HTMLElement>(".site-top");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const phone = matchMedia("(max-width: 800px)");
  const closing = document.querySelector(".ycnr-final");
  const events = new AbortController();
  const { signal } = events;
  const began = performance.now();
  let last = began;
  let idleBursts = 0;
  let atEnd = false;
  let inView = false;
  let burstUntil = 0;
  let wake = 0;
  let frame = 0;

  function activity() {
    last = performance.now();
  }

  function update() {
    clearTimeout(wake);
    const now = performance.now();
    const end = began + (phone.matches ? 10000 : 30000);
    const enabled = !dismissed.current && !calm.matches &&
      getComputedStyle(launch).visibility === "visible" && !document.hidden;
    const invite = enabled && now < end;
    if (!enabled) {
      burstUntil = 0;
      last = now;
    } else if (now >= end && now >= burstUntil) {
      if (!atEnd && inView) {
        atEnd = true;
        burstUntil = now + 4940;
        last = burstUntil;
      } else if (idleBursts < 2 && now >= Math.max(last, end) + 20000) {
        idleBursts++;
        burstUntil = now + 4940;
        last = burstUntil;
      }
    }
    root.toggleAttribute("data-invite", invite);
    root.toggleAttribute("data-pulse", invite || (enabled && now < burstUntil));
    if (enabled) {
      const due = now < end ? end : now < burstUntil ? burstUntil :
        idleBursts < 2 ? Math.max(last, end) + 20000 : Infinity;
      if (Number.isFinite(due)) wake = window.setTimeout(update, Math.max(1, due - now));
      if (!invite && teaser.contains(document.activeElement)) launch.focus({ preventScroll: true });
    }
  }

  // Move the document, never the controls. Check again after the browser's
  // native focus scroll. A focused field already suppresses the whole stack.
  function clearFocus() {
    const target = document.activeElement;
    if (!(target instanceof HTMLElement) || target === arrow || root.contains(target) ||
        target.contains(root) || target.id === "main-content" || !target.matches(":focus-visible") ||
        getComputedStyle(launch).visibility !== "visible") return;
    const r = target.getBoundingClientRect();
    const stack = [launch, arrow, teaser].flatMap(el => {
      if (!el || getComputedStyle(el).visibility !== "visible") return [];
      const b = el.getBoundingClientRect();
      return r.right > b.left - 8 && r.left < b.right + 8 ? [b] : [];
    });
    if (stack.some(b => r.bottom > b.top - 12 && r.top < b.bottom + 12)) {
      const top = Math.min(...stack.map(b => b.top));
      window.scrollBy({ top: Math.ceil(r.bottom - top + 12), behavior: "instant" });
    }
  }

  function refresh() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      update();
      clearFocus();
    });
  }

  function align() {
    const width = launch.getBoundingClientRect().width;
    root.style.setProperty("--launcher-width", width + "px");
    arrow?.style.setProperty("--launcher-width", width + "px");
    refresh();
  }

  const sizes = new ResizeObserver(align);
  sizes.observe(launch);
  const ending = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    update();
  });
  if (closing) ending.observe(closing);
  const changes = new MutationObserver(refresh);
  changes.observe(root, { attributes: true, attributeFilter: ["data-open"] });
  const menu = document.getElementById("navbar-menu-capsule-button");
  if (menu) changes.observe(menu, { attributes: true, attributeFilter: ["aria-expanded"] });
  for (const type of ["pointerdown", "keydown", "pointermove", "scroll", "focusin", "focusout"]) {
    window.addEventListener(type, activity, { capture: true, passive: true, signal });
  }
  for (const type of ["focusin", "focusout", "pageshow", "resize"]) {
    window.addEventListener(type, refresh, { capture: true, signal });
  }
  document.addEventListener("visibilitychange", refresh, { signal });
  calm.addEventListener("change", refresh, { signal });
  phone.addEventListener("change", refresh, { signal });
  align();
  update();
  return () => {
    events.abort();
    sizes.disconnect();
    ending.disconnect();
    changes.disconnect();
    clearTimeout(wake);
    cancelAnimationFrame(frame);
    arrow?.style.removeProperty("--launcher-width");
  };
}
