"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { Notice } from "./flow";

const GuidedChat = lazy(() => import("./GuidedChat"));
const portrait = "/founder/yaseen-320.webp";

export function ChatIsland(props: Notice) {
  const home = usePathname() === "/";
  const dismissed = useRef(false);
  const scrolled = useRef(false);
  const [image, setImage] = useState<HTMLImageElement>();
  useEffect(() => {
    if (!home) return;
    let active = true;
    // A visitor can scroll down and back before the lazy chat is ready.
    scrolled.current = window.scrollY !== 0;
    const rememberScroll = () => { scrolled.current = true; };
    document.addEventListener("scroll", rememberScroll, { once: true, passive: true });
    // Prepare all static resources before offering chat. Opening and the
    // first two answers then work offline, without loading any further code.
    const prepare = () => {
      const photo = new Image();
      photo.src = portrait;
      void Promise.all([photo.decode(), import("./GuidedChat")])
        .then(() => { if (active) setImage(photo); })
        .catch(() => { /* Independent contact links remain available. */ });
    };
    const timer = window.setTimeout(prepare, 900);
    return () => {
      document.removeEventListener("scroll", rememberScroll);
      active = false;
      clearTimeout(timer);
    };
  }, [home]);
  return home && image ? (
    <Suspense fallback={null}>
      <GuidedChat notice={props} dismissed={dismissed} scrolled={scrolled} portrait={image} />
    </Suspense>
  ) : null;
}
