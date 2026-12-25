"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { isCalmRoute, isCinematicEnabled } from "@/lib/motion/config";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

export interface YcnThemeToggleProps {
  className?: string;
  size?: "sm" | "md";
}

/**
 * YcnThemeToggle
 *
 * Smooth native theme switch primitive inspired by the 21st.dev View Transitions pattern:
 * - Native document.startViewTransition() with radial clip reveal from the button coordinate.
 * - Zero external animation dependencies (no Framer Motion).
 * - Instant fallback for browsers without View Transitions API or under prefers-reduced-motion.
 * - Full integration with next-themes, preserving SSR hydration, persistence, and token consistency.
 * - Accessible state label describing action: "Switch to dark theme" / "Switch to light theme".
 * - Min 44x44px interactive tap target.
 */
export function YcnThemeToggle({ className = "", size = "md" }: YcnThemeToggleProps) {
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme, resolvedTheme } = useTheme();
  const active = useRef<ViewTransition | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" || theme === "dark" : true;
  const nextTheme = isDark ? "light" : "dark";
  const actionLabel = isDark ? "Switch to light theme" : "Switch to dark theme";

  const toggleTheme = useCallback(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const root = document.documentElement;
    const change = () => flushSync(() => { setTheme(nextTheme); });
    const calm = !isCinematicEnabled() || isCalmRoute(location.pathname);
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect || calm || prefersReduced || !("startViewTransition" in document)) {
      change();
      return;
    }

    // Both directions uncover the new snapshot. next-themes applies the
    // final palette in the update callback, before the browser captures it.
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty("--theme-origin", `${x}px ${y}px`);
    root.style.setProperty("--theme-radius", `${radius}px`);
    root.dataset.themeTransition = "spread";
    const duration = 920;
    root.style.setProperty("--theme-spread-time", `${duration}ms`);
    let deadline: number | undefined;
    const transition = document.startViewTransition(() => {
      change();
      // Slow snapshot compositing can retain the old page long after the
      // reveal. Bound the effect from the moment the palette changes.
      deadline = window.setTimeout(() => {
        transition.skipTransition();
        clear();
      }, duration + 70);
    });
    const clear = () => {
      window.clearTimeout(deadline);
      if (active.current !== transition) return;
      active.current = null;
      delete root.dataset.themeTransition;
      root.style.removeProperty("--theme-spread-time");
      root.style.removeProperty("--theme-origin");
      root.style.removeProperty("--theme-radius");
    };
    transition.ready.catch(() => { /* A second toggle can skip the snapshot. */ });
    transition.finished.then(clear, clear);
    active.current = transition;
  }, [nextTheme, setTheme]);

  const targetSizeClasses = size === "sm" ? "w-9 h-9 min-h-[36px] min-w-[36px]" : "w-11 h-11 min-h-[44px] min-w-[44px]";

  return (
    <button
      id="navbar-theme-toggle"
      data-testid="navbar-theme-toggle"
      ref={buttonRef}
      type="button"
      onClick={toggleTheme}
      aria-label={actionLabel}
      title={actionLabel}
      className={`group relative inline-flex items-center justify-center rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] hover:border-[var(--action-blue)] transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] cursor-pointer ${targetSizeClasses} ${className}`}
    >
      <span className="relative flex items-center justify-center w-full h-full">
        {/* Sun Icon (shown in dark mode) */}
        <Sun
          className={`w-4 h-4 transition-all duration-[920ms] ease-[cubic-bezier(0.32,0,0.24,1)] transform ${
            isDark
              ? "opacity-100 rotate-0 scale-100"
              : "opacity-0 -rotate-90 scale-50 absolute"
          }`}
          aria-hidden="true"
        />
        {/* Moon Icon (shown in light mode) */}
        <Moon
          className={`w-4 h-4 transition-all duration-[920ms] ease-[cubic-bezier(0.32,0,0.24,1)] transform ${
            isDark
              ? "opacity-0 rotate-90 scale-50 absolute"
              : "opacity-100 rotate-0 scale-100"
          }`}
          aria-hidden="true"
        />
      </span>
    </button>
  );
}
