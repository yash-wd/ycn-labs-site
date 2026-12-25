"use client";

import React, { useEffect, useRef, useState, forwardRef } from "react";
import { gsap } from "gsap";
import { isCalmRoute, isCinematicEnabled } from "@/lib/motion/config";
import { usePathname } from "next/navigation";

export interface YcnSignalBorderProps {
  children: React.ReactNode;
  mode?: "interactive" | "accent" | "ambient" | "continuous";
  className?: string;
  borderRadius?: number;
  active?: boolean;
  id?: string;
  style?: React.CSSProperties;
  "data-testid"?: string;
}

/**
 * YcnSignalBorder
 *
 * Core YCN animated border primitive:
 * - A point of energy / signal traveling along a technical datum line.
 * - Derived from the luminous signal endpoint in the YCN Labs identity.
 * - Modes:
 *   * interactive: calm/static base border, one single signal pass on hover/focus.
 *   * continuous: subtle continuous moving signal border (calm 80 px/s loop) with hover/focus/active enhancement.
 *   * accent: slightly enhanced visibility for primary actions.
 *   * ambient: very slow, restrained continuous sweep reserved for key conversion controls.
 * - Claude E4 Progressive Enhancement & Gate B2 Engine:
 *   * Feature-detects CSS Houdini / modern animation support.
 *   * Continuous mode: distance-based phase driven by shared gsap.ticker at 80 px/s (±5%).
 *   * Preserves exact physical travel distance across resize/morphing without position jumps.
 *   * Off-screen and background tab pausing via IntersectionObserver + visibilitychange.
 *   * Under prefers-reduced-motion, renders a crisp static composed frame (static highlight).
 *   * 100% theme-aware using CSS variables (--action-blue, --border-subtle, --signal-cyan).
 *   * Cyan is strictly contained to the optical signal point and never text.
 */
/**
 * Owner decision 13 Nov 2026 (accessibility exception to the NAV-07 motion freeze, WCAG 2.2.2):
 * Signal borders no longer loop. The header only shows its highlight during a pass.
 * Set to true only with a visitor-facing pause control that covers every instance.
 */
const SIGNAL_LOOPING = false;

export const YcnSignalBorder = forwardRef<HTMLDivElement, YcnSignalBorderProps>(
  function YcnSignalBorder(
    {
      children,
      mode = "interactive",
      className = "",
      borderRadius = 8,
      active = false,
      id,
      style,
      "data-testid": dataTestId,
    },
    ref
  ) {
  const path = usePathname();
  const [mounted, setMounted] = useState(false);
  const [supportsAdvancedAnimation, setSupportsAdvancedAnimation] = useState(false);
  const [isReducedMotion, setIsReducedMotion] = useState(false);

  // SVG path dimensions follow the actual menu-pill width, including GSAP's
  // desktop expand/collapse. Unlike a rotated conic square, this makes the
  // luminous dash traverse the *entire* rounded perimeter on every viewport.
  const orbitSvgRef = useRef<SVGSVGElement>(null);
  const orbitRectRef = useRef<SVGRectElement>(null);
  const actualPerimeterRef = useRef<number>(250.38);
  const distanceRef = useRef<number>(0);
  const [orbitSize, setOrbitSize] = useState({ width: 0, height: 0 });
  const hasSize = orbitSize.width > 4 && orbitSize.height > 4;

  useEffect(() => {
    setMounted(true);
    // Feature detect CSS @property / animation composition support
    try {
      const isPropertySupported =
        typeof window !== "undefined" &&
        typeof (window as unknown as { CSS?: { registerProperty?: unknown } }).CSS?.registerProperty === "function";
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setIsReducedMotion(prefersReduced);
      // SVG dash-offset motion does not require CSS Houdini. Keep the original
      // advanced-gradient fallback policy for non-continuous CTA variants.
      const isContinuousMode = mode === "continuous";
      setSupportsAdvancedAnimation(
        isContinuousMode ? true : (isPropertySupported && !prefersReduced)
      );
    } catch {
      setSupportsAdvancedAnimation(false);
    }
  }, [mode]);

  useEffect(() => {
    if (!mounted || (mode !== "continuous" && mode !== "accent")) return;
    const svg = orbitSvgRef.current;
    if (!svg) return;

    if (mode === "accent" && !svg.closest("#navbar-root:not([data-still])")) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      const width = Math.max(0, Math.round(rect.width * 10) / 10);
      const height = Math.max(0, Math.round(rect.height * 10) / 10);
      if (width < 4 || height < 4) return;
      setOrbitSize((prior) =>
        prior.width === width && prior.height === height ? prior : { width, height }
      );
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(svg);
    if (!observer) window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      if (!observer) window.removeEventListener("resize", measure);
    };
  }, [mounted, mode, path]);

  // Animation timing & intensity per mode
  const isContinuous = mode === "continuous";
  const isAmbient = mode === "ambient";
  const isAccent = mode === "accent";
  const isInteractive = mode === "interactive";

  // Inset rectangle path coordinates (stroke centerline):
  // <rect x={1.25} y={1.25} width={rectW} height={rectH} rx={rectRx} strokeWidth={2.25} />
  const rectW = Math.max(0, orbitSize.width - 2.5);
  const rectH = Math.max(0, orbitSize.height - 2.5);
  const rectRx = Math.min(rectH / 2, borderRadius);
  const straightLen = Math.max(0, rectW - 2 * rectRx);
  const perimeter = Math.max(10, 2 * straightLen + Math.PI * rectH);
  const dashPct = Math.min(45, Math.max(2, (24 / perimeter) * 100));
  const strokeDasharray = `${dashPct.toFixed(2)} ${(100 - dashPct).toFixed(2)}`;

  // Keep actualPerimeterRef in sync with measured inset perimeter
  const length = isContinuous ? perimeter : 2 * (rectW + rectH - 4 * rectRx) + 2 * Math.PI * rectRx;
  actualPerimeterRef.current = length;

  // NAV-07 / Gate B2: Shared rAF Ticker & Monotonic Distance-Based Phase Engine
  // Target physical travel speed: 80 px/s (±5%).
  // Uses gsap.ticker (the single approved animation clock) to accumulate distance = distance + deltaTime/1000 * 80 px.
  // Physical offset along path = distance % perimeter.
  // Preserves exact travel distance through resize/morph (no position jumps).
  // Automatically suspends decorative ticker when hidden (visibilitychange) or off-screen (IntersectionObserver).
  useEffect(() => {
    if (!mounted || (mode !== "continuous" && mode !== "accent")) return;
    const svg = orbitSvgRef.current;
    if (!svg) return;

    const wrapper = svg.parentElement!;
    const header = wrapper.closest("#navbar-root:not([data-still])");
    // Reset the phase before a finite pass. At rest the ordinary border stands alone.
    if (isReducedMotion || !SIGNAL_LOOPING) {
      if (orbitRectRef.current) {
        orbitRectRef.current.style.strokeDashoffset = "0";
        orbitRectRef.current.setAttribute("stroke-dashoffset", "0");
      }
    }
    if (!header || !orbitRectRef.current) return;
    const perimeterSvg = svg;

    // A single pass, never an autonomous loop. Keep the phase proportional
    // while the pill morphs, and travel in CSS pixels at each steady size.
    const TARGET_SPEED_PX_PER_SEC = 80;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = !!wrapper.closest("#mobile-nav-sheet");
    const el = orbitRectRef.current;
    // The hero CTA is static. Both header lights can run together.
    const tail = svg.querySelectorAll<SVGRectElement>("[data-tail]");
    let inView = false, first = true;
    let started = 0, last = 0, duration = 0, priorLength = 0;
    let resetTimer = 0;
    const stopTicker = () => {
      gsap.ticker.remove(onTick);
      clearTimeout(resetTimer);
      started = 0;
      el.style.strokeDashoffset = "0";
      el.setAttribute("stroke-dashoffset", "0");
      el.style.opacity = "0";
      delete perimeterSvg.dataset.running;
    };
    function onTick() {
      const now = performance.now();
      const elapsed = now - started;
      if (elapsed >= duration) return stopTicker();
      const L = actualPerimeterRef.current;
      if (priorLength !== L) distanceRef.current *= L / priorLength;
      priorLength = L;
      const dtSec = (now - last) / 1000;
      last = now;
      distanceRef.current = (distanceRef.current + dtSec * TARGET_SPEED_PX_PER_SEC) % L;
      const posUnits = (distanceRef.current / L) * 100;
      const offset = (-posUnits).toFixed(3);
      el.style.strokeDashoffset = offset;
      el.setAttribute("stroke-dashoffset", offset);
      const fade = Math.min(1, (duration - elapsed) / 260);
      el.style.opacity = String(fade);
      // Taper from the back of the head in physical pixels, even as Menu expands.
      tail.forEach((part, index) => {
        part.style.strokeDashoffset = String(-posUnits + (index + 1) * 500 / L);
        part.style.opacity = String(fade * (1 - (index + 1) / (tail.length + 1)));
      });
    }
    function eligible() {
      return inView && !document.hidden && !reduced.matches &&
        (mobile || (!header?.querySelector("#mobile-nav-sheet")));
    }
    function start() {
      if (!eligible() || started) return;
      first = false;
      started = last = performance.now();
      priorLength = actualPerimeterRef.current;
      distanceRef.current = 0;
      duration = Math.min(4200, priorLength / TARGET_SPEED_PX_PER_SEC * 1000);
      resetTimer = window.setTimeout(stopTicker, duration);
      perimeterSvg.dataset.running = "";
      gsap.ticker.add(onTick);
    }
    function update() {
      if (!eligible()) stopTicker();
      else if (first) start();
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        inView = entry.isIntersecting;
      }
      update();
    });
    observer.observe(svg);
    const sheet = new MutationObserver(update);
    sheet.observe(header, { childList: true });
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(":focus-visible")) start();
    };
    wrapper.addEventListener("pointerenter", start);
    wrapper.addEventListener("focusin", focus);
    document.addEventListener("visibilitychange", update);
    reduced.addEventListener("change", update);
    return () => {
      stopTicker();
      observer.disconnect();
      sheet.disconnect();
      wrapper.removeEventListener("pointerenter", start);
      wrapper.removeEventListener("focusin", focus);
      document.removeEventListener("visibilitychange", update);
      reduced.removeEventListener("change", update);
    };
  }, [mounted, mode, isReducedMotion, isAccent, path, hasSize]);

  return (
    <div
      ref={ref}
      id={id}
      data-testid={dataTestId}
      className={`relative inline-flex ${borderRadius === 999 ? "w-full h-full" : ""} p-[1px] group/signal overflow-hidden ${className}`}
      style={{ borderRadius: `${borderRadius}px`, ...style }}
    >
      {/* Background static base border (fallback & baseline) */}
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-[inherit] border border-[var(--border-subtle)] pointer-events-none transition-colors duration-300 group-hover/signal:border-[var(--action-blue)]/50"
      />

      {/* Continuous mode: one dash travels a normalized 100-unit SVG outline.
          ResizeObserver recalculates the real rounded rectangle through every
          expanded/collapsed menu width, including 375px mobile layouts.
          Dynamic dash calculation keeps the highlight ~24px long at any width.
          Shared gsap.ticker drives monotonic distance-based phase at 80 px/s. */}
      {mounted && isCinematicEnabled() && !isCalmRoute(path) && (isContinuous || isAccent) && (
        <svg
          ref={orbitSvgRef}
          data-signal-perimeter=""
          aria-hidden="true"
          focusable="false"
          className={`absolute inset-0 z-20 h-full w-full pointer-events-none transition-opacity duration-300 ${
            active ? "opacity-100" : "opacity-60 group-hover/signal:opacity-100 group-focus-within/signal:opacity-100"
          }`}
          viewBox={`0 0 ${Math.max(1, orbitSize.width)} ${Math.max(1, orbitSize.height)}`}
          preserveAspectRatio="none"
        >
          {hasSize && [0, 1, 2, 3, 4, 5].map(index => (
            <rect
              key={index}
              data-tail=""
              x={1.25} y={1.25} width={rectW} height={rectH} rx={rectRx}
              pathLength={100}
              fill="none"
              strokeWidth={2.25 - index * .25}
              strokeDasharray={`${510 / length} ${100 - 510 / length}`}
              opacity={0}
            />
          ))}
          {hasSize && (
            <rect
              ref={orbitRectRef}
              x={1.25}
              y={1.25}
              width={rectW}
              height={rectH}
              rx={rectRx}
              fill="none"
              stroke="var(--signal-cyan)"
              strokeWidth={2.25}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              pathLength={100}
              strokeDasharray={isAccent ? `${2400 / length} ${100 - 2400 / length}` : strokeDasharray}
              opacity={0}
              strokeDashoffset={0}
              style={{
                animation: "none",
                strokeDashoffset: isReducedMotion ? "0" : undefined,
              }}
              className="ycn-navbar-perimeter-orbit"
            />
          )}
        </svg>
      )}

      {/* Other signal modes retain the pre-existing progressive enhancement (R6 protection for Hero button). */}
      {mounted && supportsAdvancedAnimation && !isContinuous && (
        <span
          aria-hidden="true"
          data-signal-gradient=""
          className={`absolute -inset-[150%] pointer-events-none transition-opacity duration-400 motion-reduce:hidden ${
            isAmbient
              ? `opacity-80 ${SIGNAL_LOOPING ? "animate-[spin_8s_linear_infinite]" : ""}`
              : isAccent || active
              ? `opacity-90 group-hover/signal:opacity-100 ${SIGNAL_LOOPING ? "animate-[spin_4s_linear_infinite]" : ""}`
              : isInteractive
              ? `opacity-0 group-hover/signal:opacity-100 group-focus-within/signal:opacity-100 ${SIGNAL_LOOPING ? "animate-[spin_3s_linear_infinite]" : ""}`
              : "opacity-0"
          }`}
          style={{
            background: `conic-gradient(from 0deg at 50% 50%, transparent 0deg, transparent 310deg, var(--signal-cyan) 345deg, var(--action-blue) 355deg, #FFFFFF 360deg)`,
          }}
        />
      )}

      {/* Inner surface mask container */}
      <div className="relative z-10 w-full h-full rounded-[inherit] overflow-hidden">
        {children}
      </div>
    </div>
  );
});

YcnSignalBorder.displayName = "YcnSignalBorder";
