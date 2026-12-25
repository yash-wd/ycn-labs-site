"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useReview23, useReview24 } from "./r2/FounderPreview";
import styles from "./CopyrightName.module.css";

function LitName() {
  const timeout = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timeout.current), []);

  function light(name: HTMLSpanElement) {
    window.clearTimeout(timeout.current);
    // A click can follow a completed hover pass without moving the pointer.
    for (const pass of name.getAnimations({ subtree: true })) pass.currentTime = 0;
    name.dataset.lit = "";
    timeout.current = window.setTimeout(() => delete name.dataset.lit, 1200);
  }

  return (
    <span className={styles.name} onClick={event => light(event.currentTarget)}>
      YCN Labs<span aria-hidden="true" data-sheen="YCN Labs" />
    </span>
  );
}

export function CopyrightName() {
  const path = usePathname();
  const review = useReview23();
  const revised = useReview24();
  if (!review || ["/contact", "/start", "/privacy", "/terms"].includes(path)) return <>YCN Labs</>;
  if (revised) return <LitName />;
  return (
    <span className="ycn-copyright-name" onClick={({ currentTarget: name }) => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      name.getAnimations().forEach(animation => animation.cancel());
      const glow = "0 0 10px var(--ycn-logo-cyan), 0 0 18px var(--brand-signal)";
      name.animate({ textShadow: ["none", glow, glow, "none"], offset: [0, .12, .58, 1] },
        { duration: 1200, easing: "ease-out" });
    }}>YCN Labs</span>
  );
}
