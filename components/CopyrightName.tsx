"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { isCalmRoute, isCinematicEnabled } from "@/lib/motion/config";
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
  return isCinematicEnabled() && !isCalmRoute(path) ? <LitName /> : <>YCN Labs</>;
}
