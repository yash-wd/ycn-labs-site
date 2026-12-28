// One frame coordinates the invite, launcher and the existing SiteMotion
// arrow. The arrow controller retains its own scroll and footer eligibility.
const controls = [
  "a[href]", "button", "summary", "input", "select", "textarea", "label", "iframe",
  "[contenteditable=true]", "[role=button]", "[role=link]", "[role=tab]", "[tabindex='0']",
  ".ycnr-final-box p", ".ycnr-final-box h2", "footer p", "[data-privacy-notice]",
].join(",");

export function place(root: HTMLElement, dismissed: { current: boolean }) {
  const launch = root.querySelector<HTMLElement>("[data-chat-launch]")!;
  const teaser = root.querySelector<HTMLElement>(".chat-invite")!;
  const arrow = document.querySelector<HTMLElement>(".site-top");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const viewport = window.visualViewport;
  const began = performance.now();
  let last = began;
  let idleBursts = 0;
  let atEnd = false;
  let burstUntil = 0;
  let frame = 0;
  let wake = 0;
  let disposed = false;
  let lift = 0;
  let targets: Element[] = [];
  const refresh = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(measure);
  };
  function scan() {
    targets = Array.from(document.querySelectorAll(controls))
      .filter(el => el !== arrow && !root.contains(el) && !el.contains(root));
    refresh();
  }
  function activity() {
    last = performance.now();
    refresh();
  }
  function measure() {
    frame = 0;
    clearTimeout(wake);
    const now = performance.now();
    const narrow = innerWidth <= 800;
    const end = began + (narrow ? 10000 : 30000);
    const focused = document.activeElement;
    const keyboard = viewport && viewport.height < innerHeight - 100 && viewport.scale === 1;
    const suppressed = document.hidden || root.hasAttribute("data-open") || keyboard ||
      focused?.matches("input,textarea,select,[contenteditable=true]") ||
      document.querySelector('#navbar-menu-capsule-button[aria-expanded="true"], dialog[open]');
    const rest = launch.getBoundingClientRect();
    const right = innerWidth - rest.right;
    const bottom = innerHeight - rest.bottom - lift;
    const top = rest.top + lift;
    const boxes: DOMRect[] = [];
    for (const el of targets) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top >= innerHeight || el.closest("[hidden],[inert]")) continue;
      if (getComputedStyle(el).visibility === "hidden") continue;
      boxes.push(r);
    }
    const hits = (left: number, y: number, width: number, height: number, margin: number) =>
      boxes.filter(r => r.left < left + width + margin && r.right > left - margin &&
        r.top < y + height + margin && r.bottom > y - margin);
    let next = 0;
    const cap = narrow || innerHeight < 650 ? 140 : Math.min(260, innerHeight / 3);
    while (next <= cap) {
      const conflicts = hits(rest.left, top - next, rest.width, rest.height, 14);
      if (!conflicts.length) break;
      next = Math.ceil(top + rest.height + 14 - Math.min(...conflicts.map(r => r.top)));
    }
    const hidden = !!suppressed || next > cap || top - next < 116;
    const tip = teaser.getBoundingClientRect();
    const safeTip = !hidden && !next && !hits(tip.left, tip.top, tip.width, tip.height, 9).length;
    const enabled = !dismissed.current && !calm.matches;
    const invite = enabled && safeTip && now < end;
    const closing = document.querySelector(".ycnr-final")?.getBoundingClientRect();
    const reached = closing && closing.top < innerHeight && closing.bottom > 0;
    if (!enabled || hidden) {
      burstUntil = 0;
      last = now;
    } else if (now >= end && now >= burstUntil) {
      if (!atEnd && reached) {
        atEnd = true;
        burstUntil = now + 4940;
        last = burstUntil;
      } else if (idleBursts < 2 && now >= Math.max(last, end) + 20000) {
        idleBursts++;
        burstUntil = now + 4940;
        last = burstUntil;
      }
    }
    lift = hidden ? 0 : next;
    const arrowLeft = rest.left + (rest.width - 46) / 2;
    const arrowTop = top - lift - 60;
    const blockArrow = hidden || arrowTop < 116 || hits(arrowLeft, arrowTop, 46, 46, 10).length > 0;
    root.style.setProperty("--lift", lift + "px");
    root.style.setProperty("--launcher-width", rest.width + "px");
    root.toggleAttribute("data-blocked", hidden);
    root.toggleAttribute("data-invite", invite);
    root.toggleAttribute("data-pulse", invite || (enabled && !hidden && now < burstUntil));
    if (arrow) {
      arrow.toggleAttribute("data-chat-blocked", blockArrow);
      arrow.style.setProperty("--chat-right", right + (rest.width - 46) / 2 + "px");
      arrow.style.setProperty("--chat-bottom", bottom + lift + 70 + "px");
    }
    if (enabled && !hidden) {
      const due = now < end ? end : now < burstUntil ? burstUntil :
        idleBursts < 2 ? Math.max(last, end) + 20000 : Infinity;
      if (Number.isFinite(due)) wake = window.setTimeout(refresh, Math.max(1, due - now));
    }
    if (!invite && teaser.contains(focused) && !hidden) launch.focus({ preventScroll: true });
  }

  const events = new AbortController();
  const listen = (target: EventTarget, names: string[], fn: () => void) => {
    for (const name of names) target.addEventListener(name, fn, { passive: true, capture: true, signal: events.signal });
  };
  listen(window, ["scroll", "pointerdown", "keydown", "pointermove", "focusin", "focusout"], activity);
  listen(window, ["resize", "pageshow", "toggle", "transitionend", "animationend"], refresh);
  listen(document, ["visibilitychange"], activity);
  listen(calm, ["change"], refresh);
  if (viewport) listen(viewport, ["resize", "scroll"], refresh);
  const changes = new MutationObserver(scan);
  changes.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["open", "hidden", "inert", "aria-expanded", "data-open"] });
  const sizes = new ResizeObserver(refresh);
  for (const el of [document.body, launch, teaser]) sizes.observe(el);
  void document.fonts.ready.then(refresh);
  scan();
  return () => {
    disposed = true;
    events.abort();
    sizes.disconnect();
    changes.disconnect();
    clearTimeout(wake);
    cancelAnimationFrame(frame);
    arrow?.removeAttribute("data-chat-blocked");
    arrow?.style.removeProperty("--chat-bottom");
    arrow?.style.removeProperty("--chat-right");
  };
}
