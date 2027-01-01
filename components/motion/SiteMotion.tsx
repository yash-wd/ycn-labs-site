"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp } from "lucide-react";
import { isCalmRoute, isCinematicEnabled } from "@/lib/motion/config";
import { returnToTop } from "@/lib/motion/return-to-top";
import { trackHeader } from "@/lib/motion/reading";

// Run from the shared layout so new pages, streamed content and the 404 inherit
// motion. The homepage owns its GSAP choreography. Forms never need that runtime.
function revealContent(main: HTMLElement, signal: AbortSignal) {
  const targets = "h1, h2, h3, [data-motion-card], [data-motion-hero-support], section > p, h1 + p, article > p";
  const seen = new WeakSet<Element>();
  const active = new Map<Element, Animation>();
  const observer = new IntersectionObserver(entries => {
    let order = 0;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || signal.aborted) continue;
      observer.unobserve(target);
      if (target.matches(":focus-within") || target.closest("[hidden], [inert]")) continue;
      const heading = target.matches("h1,h2");
      const animation = target.animate([
        { opacity: heading ? .8 : .68, translate: heading ? "0 9px" : "0 14px" },
        { opacity: 1, translate: "0 0" },
      ], {
        duration: 720, delay: Math.min(order++, 3) * 55,
        easing: "cubic-bezier(.22,.68,.28,1)", fill: "backwards",
      });
      active.set(target, animation);
      animation.onfinish = () => active.delete(target);
    }
  });
  function register(node: Element) {
    if (seen.has(node) || node.closest(".ycnr,form,[role=dialog],[role=alert],[aria-live]")) return;
    if (node.parentElement?.closest("[data-motion-card]")) return;
    seen.add(node);
    observer.observe(node);
  }
  function scan(root: Element) {
    if (root.closest(".ycnr")) return;
    if (root.matches(targets)) register(root);
    root.querySelectorAll(targets).forEach(register);
  }
  scan(main);
  const updates = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) if (node instanceof Element) scan(node);
    }
  });
  updates.observe(main, { childList: true, subtree: true });
  main.addEventListener("focusin", event => {
    for (const [target, animation] of active) {
      if (target.contains(event.target as Node)) animation.finish();
    }
  }, { signal });
  signal.addEventListener("abort", () => {
    updates.disconnect();
    observer.disconnect();
    active.forEach(animation => animation.cancel());
    active.clear();
  }, { once: true });
}

// Include native controls, custom controls, and labels that forward taps.
const controls = [
  "a[href]", "button", "input", "textarea", "select", "label", "summary", "iframe",
  "[contenteditable=true]", "[role=button]", "[role=link]", "[role=tab]", "[tabindex]:not([tabindex='-1'])",
].join(",");
const keepClear = [
  controls, "p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "dt", "dd", "figcaption", "blockquote",
].join(",");

function blocked(control: HTMLElement, narrow: boolean) {
  const box = control.getBoundingClientRect();
  // Allow space for the focus outline and the last few pixels of a reveal.
  const sideGap = 8;
  const verticalGap = 12;
  const obstacles: DOMRect[] = [];
  for (const target of document.querySelectorAll(narrow ? controls : keepClear)) {
    if (target === control || target.contains(control)) continue;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.right <= box.left - sideGap || rect.left >= box.right + sideGap) continue;
    if (narrow) obstacles.push(rect);
    else if (rect.bottom > box.top - verticalGap && rect.top < box.bottom + verticalGap) return true;
  }
  if (!narrow) return false;

  // Whole cards can be links. Prefer the resting corner, then the closest
  // clear spot above it, keeping the button in the lower half of the screen.
  const restingTop = control.offsetTop;
  let top = restingTop;
  for (const rect of obstacles.sort((a, b) => b.bottom - a.bottom)) {
    if (rect.bottom <= top - verticalGap) break;
    if (rect.top >= top + box.height + verticalGap) continue;
    top = Math.floor(rect.top - verticalGap - box.height);
    if (top + box.height / 2 < innerHeight / 2) return true;
  }
  control.style.translate = top === restingTop ? "" : `0 ${top - restingTop}px`;
  return false;
}

export function SiteMotion() {
  const path = usePathname();
  const form = path === "/contact" || path === "/start";
  const calm = isCalmRoute(path) || !isCinematicEnabled();
  const returning = useRef<AbortController | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const main = document.getElementById("main-content");
    const control = button.current;
    if (!main) return;
    const events = new AbortController();
    const { signal } = events;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let motion: AbortController | undefined;
    const start = () => {
      motion?.abort();
      if (reduced.matches) return;
      motion = new AbortController();
      if (!calm) trackHeader(motion.signal);
      if (!calm && path !== "/") revealContent(main, motion.signal);
    };
    start();
    reduced.addEventListener("change", start, { signal });

    if (!control) return () => {
      events.abort();
      motion?.abort();
    };

    const wide = matchMedia("(min-width: 1280px)");
    const footer = document.querySelector("footer:not(main footer)");
    let previous = scrollY;
    let upward = false;
    let idle = 0;
    let fade: Animation | undefined;
    let frame = 0;

    const hide = () => {
      fade?.cancel();
      fade = undefined;
      control.style.removeProperty("translate");
      if (!control.hidden) control.hidden = true;
      if (control.inert) control.inert = false;
    };
    const expire = () => {
      if (document.querySelector(".guided-chat") || wide.matches || control.matches(":focus-visible")) return;
      if (control.hidden) {
        upward = false;
        return;
      }
      upward = false;
      if (calm || reduced.matches) return hide();
      control.inert = true;
      fade = control.animate({ opacity: [1, 0] }, { duration: 180, fill: "forwards" });
      fade.onfinish = hide;
    };
    const paint = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - innerHeight;
      const focused = document.activeElement;
      const narrow = !wide.matches;
      const y = Math.max(0, Math.min(max, scrollY));
      if (document.querySelector(".guided-chat")) {
        previous = y;
        clearTimeout(idle);
        if (fade) hide();
        control.style.removeProperty("translate");
        if (!y) return hide();
        if (control.hidden) control.hidden = false;
        control.style.setProperty("--read", String(Math.min(1, y / Math.max(1, max))));
        return;
      }
      const moving = y !== previous;
      if (moving) {
        if (fade) hide();
        upward = narrow && y < previous;
        previous = y;
        clearTimeout(idle);
        if (upward) idle = window.setTimeout(expire, 1500);
      }
      // Short pages may offer only a small clear gap before the footer.
      const eligible = narrow
        ? y > 96 && (!footer || footer.getBoundingClientRect().top >= innerHeight)
        : y >= Math.min(560, innerHeight * .8);
      if (!eligible || (narrow && !upward && (moving || !fade)) ||
          document.querySelector('#navbar-menu-capsule-button[aria-expanded="true"]') ||
          focused?.matches("input,textarea,select,[contenteditable=true]") || blocked(control, narrow)) {
        return hide();
      }
      if (fade) return;
      if (control.hidden) control.hidden = false;
      control.style.setProperty("--read", String(Math.min(1, y / Math.max(1, max))));
    };
    const update = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const resize = new ResizeObserver(update);
    resize.observe(document.body);
    control.addEventListener("blur", () => {
      if (!wide.matches) {
        clearTimeout(idle);
        idle = window.setTimeout(expire, 1500);
      }
    }, { signal });
    wide.addEventListener("change", () => {
      upward = false;
      previous = scrollY;
      clearTimeout(idle);
      hide();
      update();
    }, { signal });
    const changes = new MutationObserver(update);
    changes.observe(document.body, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ["hidden", "open", "aria-expanded", "inert", "href", "tabindex"],
    });
    for (const event of ["transitionend", "animationend", "load"]) {
      document.addEventListener(event, update, { capture: true, signal });
    }
    window.visualViewport?.addEventListener("resize", update, { signal });
    for (const event of ["scroll", "resize", "pageshow", "focusin", "focusout", "click", "keyup"]) {
      window.addEventListener(event, update, { passive: true, signal });
    }
    update();
    return () => {
      events.abort();
      motion?.abort();
      returning.current?.abort();
      resize.disconnect();
      changes.disconnect();
      clearTimeout(idle);
      hide();
      cancelAnimationFrame(frame);
    };
  }, [path, calm]);

  if (form) return null;

  function goTop() {
    const main = document.getElementById("main-content");
    main?.setAttribute("tabindex", "-1");
    main?.focus({ preventScroll: true });
    returning.current?.abort();
    const instant = calm || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!instant) {
      returning.current = new AbortController();
      returnToTop(returning.current);
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  return (
    <button ref={button} hidden data-calm={calm || undefined} type="button" aria-label="Back to top" className="site-top" onClick={goTop}>
      <svg aria-hidden="true" viewBox="0 0 48 48" className="site-top-ring">
        <circle cx="24" cy="24" r="22" pathLength="1" />
      </svg>
      <ArrowUp aria-hidden="true" size={20} />
    </button>
  );
}
