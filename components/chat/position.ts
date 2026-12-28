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
  let observed = new Map<Element, Element[]>();
  const nearby = new Set<Element>();
  let lane: IntersectionObserver;
  const closing = document.querySelector(".ycnr-final");
  const refresh = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(measure);
  };
  // The widest stack is the desktop launcher plus invitation. Include a
  // buffer for scrolling, the raised arrow, focus outlines and both ripples.
  function resizeLane() {
    lane?.disconnect();
    nearby.clear();
    const left = Math.max(0, innerWidth - 560);
    const top = innerWidth <= 800 || innerHeight < 650 ? 480 : Math.min(0, 620 - innerHeight);
    lane = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && observed.has(entry.target)) nearby.add(entry.target);
        else nearby.delete(entry.target);
      }
      refresh();
    }, { rootMargin: `${top}px 0px 160px -${left}px` });
    for (const el of observed.keys()) lane.observe(el);
    refresh();
  }
  function scan() {
    const targets = new Map<Element, Element[]>();
    for (const el of document.querySelectorAll(controls)) {
      if (el === arrow || root.contains(el) || el.contains(root)) continue;
      // The interactive demos have their own clipped scroll areas. Track
      // each panel as a group so its controls stay protected as it scrolls.
      const anchor = el.closest('[role="tabpanel"]') ?? el;
      const group = targets.get(anchor);
      if (group) group.push(el);
      else targets.set(anchor, [el]);
    }
    for (const el of observed.keys()) {
      if (!targets.has(el)) {
        lane.unobserve(el);
        nearby.delete(el);
      }
    }
    for (const el of targets.keys()) if (!observed.has(el)) lane.observe(el);
    observed = targets;
    refresh();
  }
  function activity() {
    last = performance.now();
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
      document.querySelector('#navbar-menu-capsule-button[aria-expanded="true"], dialog[open]');
    const rest = launch.getBoundingClientRect();
    const right = innerWidth - rest.right;
    const bottom = innerHeight - rest.bottom - lift;
    const top = rest.top + lift;
    const boxes: DOMRect[] = [];
    for (const anchor of nearby) for (const el of observed.get(anchor) ?? []) {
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
    const enabled = !dismissed.current && !calm.matches;
    const tip = enabled && !hidden && !next && now < end ? teaser.getBoundingClientRect() : null;
    const invite = !!tip && !hits(tip.left, tip.top, tip.width, tip.height, 9).length;
    const finalBox = enabled && !atEnd && now >= end && closing?.getBoundingClientRect();
    const reached = finalBox && finalBox.top < innerHeight && finalBox.bottom > 0;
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
  listen(window, ["pointerdown", "keydown", "pointermove", "focusin", "focusout"], activity);
  listen(window, ["scroll"], () => { activity(); refresh(); });
  listen(window, ["resize"], resizeLane);
  listen(window, ["pageshow", "toggle", "transitionend", "animationend"], refresh);
  listen(document, ["visibilitychange"], () => { activity(); refresh(); });
  listen(calm, ["change"], refresh);
  if (viewport) listen(viewport, ["resize", "scroll"], refresh);
  const changes = new MutationObserver(records => {
    if (records.some(record => record.type === "childList" && !root.contains(record.target))) scan();
    else refresh();
  });
  changes.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["open", "hidden", "inert", "aria-expanded", "data-open"] });
  const sizes = new ResizeObserver(refresh);
  for (const el of [document.body, launch, teaser]) sizes.observe(el);
  void document.fonts.ready.then(refresh);
  resizeLane();
  scan();
  return () => {
    disposed = true;
    events.abort();
    sizes.disconnect();
    lane.disconnect();
    changes.disconnect();
    clearTimeout(wake);
    cancelAnimationFrame(frame);
    arrow?.removeAttribute("data-chat-blocked");
    arrow?.style.removeProperty("--chat-bottom");
    arrow?.style.removeProperty("--chat-right");
  };
}
