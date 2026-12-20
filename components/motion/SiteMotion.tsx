"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp } from "lucide-react";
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

export function SiteMotion() {
  const path = usePathname();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const main = document.getElementById("main-content");
    const control = button.current;
    if (!main || !control) return;
    const events = new AbortController();
    const { signal } = events;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let motion: AbortController | undefined;
    const start = () => {
      motion?.abort();
      if (reduced.matches) return;
      motion = new AbortController();
      trackHeader(motion.signal);
      if (path !== "/") revealContent(main, motion.signal);
    };
    start();
    reduced.addEventListener("change", start, { signal });

    let frame = 0;
    const paint = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - innerHeight;
      const focused = document.activeElement;
      const activeBox = focused && focused !== control && focused !== document.body && focused !== main
        ? focused.getBoundingClientRect() : null;
      const coversFocus = activeBox && activeBox.bottom > innerHeight - 72 &&
        activeBox.top < innerHeight && activeBox.right > innerWidth - 66;
      const visible = !coversFocus && scrollY >= Math.min(560, innerHeight * .8) &&
        !document.querySelector('#navbar-menu-capsule-button[aria-expanded="true"]') &&
        !focused?.matches("input,textarea,select,[contenteditable=true]");
      if (control.hidden === visible) control.hidden = !visible;
      if (visible) control.style.setProperty("--read", String(Math.min(1, scrollY / Math.max(1, max))));
    };
    const update = () => { if (!frame) frame = requestAnimationFrame(paint); };
    const resize = new ResizeObserver(update);
    resize.observe(document.body);
    for (const event of ["scroll", "resize", "pageshow", "focusin", "focusout", "click", "keyup"]) {
      window.addEventListener(event, update, { passive: true, signal });
    }
    update();
    return () => {
      events.abort();
      motion?.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [path]);

  function goTop() {
    const main = document.getElementById("main-content");
    main?.setAttribute("tabindex", "-1");
    main?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <button ref={button} hidden type="button" aria-label="Back to top" className="site-top" onClick={goTop}>
      <svg aria-hidden="true" viewBox="0 0 48 48" className="site-top-ring">
        <circle cx="24" cy="24" r="22" pathLength="1" />
      </svg>
      <ArrowUp aria-hidden="true" size={20} />
    </button>
  );
}
