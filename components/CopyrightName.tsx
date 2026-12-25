"use client";

import { usePathname } from "next/navigation";
import { useReview23 } from "./r2/FounderPreview";

export function CopyrightName() {
  const path = usePathname();
  const review = useReview23();
  if (!review || ["/contact", "/start", "/privacy", "/terms"].includes(path)) return <>YCN Labs</>;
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
