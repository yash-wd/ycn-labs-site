"use client";

import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { isCinematicEnabled } from "./config";
import { founderTop } from "./founder-fit";

gsap.registerPlugin(ScrollTrigger);

export interface UsePageMotionOptions {
  /** Skip hero G1/G2 if an entrance animation is currently active (H7). */
  deferHero?: boolean;
  cinematic?: boolean;
}

/**
 * Applies Launch Design Spec v1 effects (G1–G6) inside a scoped container.
 * - No-op when NEXT_PUBLIC_MOTION_ENABLED !== "true" (R2, T7).
 * - Hidden start states set in JS only inside gsap.matchMedia("(prefers-reduced-motion: no-preference)") (H3, H4).
 * - Zero cookies or browser-storage writes (H5).
 * - Keyboard focus guard reveals unrevealed sections immediately on focusin (H8).
 */
export function usePageMotion(
  rootRef: RefObject<HTMLElement | null>,
  options: UsePageMotionOptions = {}
) {
  const { deferHero = false, cinematic = false } = options;

  useEffect(() => {
    if (!isCinematicEnabled()) return;
    const root = rootRef.current;
    if (!root) return;

    let cancelled = false;
    if (cinematic) {
      // Reserve the hold before the deferred chunk arrives. Measure again
      // as fonts settle, including when the viewport height alone changes.
      const stage = typeof ResizeObserver !== "undefined"
        ? root.querySelector<HTMLElement>(".ycnr-founder-track > div") : null;
      const reserve = () => {
        if (!stage) return;
        const top = founderTop(stage);
        root.toggleAttribute("data-founder-fit", top !== null);
        if (top !== null) stage.style.setProperty("--founder-top", top + "px");
      };
      const sizing = stage ? new ResizeObserver(reserve) : undefined;
      if (stage) {
        reserve();
        sizing?.observe(stage);
        window.addEventListener("resize", reserve);
      }
      const release = () => {
        sizing?.disconnect();
        window.removeEventListener("resize", reserve);
        stage?.style.removeProperty("--founder-top");
        root.removeAttribute("data-founder-fit");
      };
      let dispose: (() => void) | undefined;
      let cancelIdle: (() => void) | undefined;
      // WebKit may cancel a chunk request before pagehide on reload.
      // Never leave the server-rendered page waiting on a rejected import.
      let leaving = false;
      const abandon = () => { leaving = true; };
      const resume = () => { leaving = false; };
      window.addEventListener("pageshow", resume);
      // WebKit dispatches beforeunload before it rejects a cancelled request.
      // Keep the listener only while the optional module is in flight.
      function detach() {
        window.removeEventListener("pageshow", resume);
        window.removeEventListener("beforeunload", abandon);
        window.removeEventListener("pagehide", abandon);
      }
      window.addEventListener("beforeunload", abandon, { once: true });
      window.addEventListener("pagehide", abandon, { once: true });
      void Promise.all([import("./cinematic"), document.fonts.ready]).then(([module]) => {
        detach();
        if (cancelled) return;
        // Swap the two CSS reservations for live pin spacers in the same frame.
        const frame = requestAnimationFrame(() => {
          const position = window.scrollY;
          const painted = module.paintedTargets(root);
          release();
          root.setAttribute("data-layout-ready", "");
          dispose = module.mountCinematic(root, painted);
          // Browser scroll anchoring can compensate for an intermediate
          // spacer twice while the CSS and ScrollTrigger holds swap.
          if (window.scrollY !== position) {
            window.scrollTo({ top: position, behavior: "instant" });
            ScrollTrigger.update();
          }
        });
        cancelIdle = () => cancelAnimationFrame(frame);
      }, (error: unknown) => {
        if (cancelled) return;
        release();
        root.setAttribute("data-layout-ready", "");
        // Keep static content available immediately. Allow the previous
        // document to leave before reporting an active-page failure.
        const report = window.setTimeout(() => {
          detach();
          if (!cancelled && !leaving) console.error("Cinematic module failed to load", error);
        }, 500);
        cancelIdle = () => clearTimeout(report);
      });
      return () => {
        detach();
        release();
        cancelled = true;
        cancelIdle?.();
        dispose?.();
        root.removeAttribute("data-layout-ready");
      };
    }
    const mm = gsap.matchMedia();

    const revealElementImmediately = (el: HTMLElement) => {
      gsap.killTweensOf(el);
      gsap.set(el, { opacity: 1, y: 0, scale: 1, clearProps: "transform,opacity" });
      el.dataset.motionRevealed = "true";
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const revealParent = target.closest(
        "[data-motion-section], [data-motion-card], [data-motion-hero-support]"
      ) as HTMLElement | null;
      if (revealParent && revealParent.dataset.motionRevealed !== "true") {
        revealElementImmediately(revealParent);
      }
    };

    root.addEventListener("focusin", onFocusIn);

    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const isMobile = window.matchMedia("(max-width: 1023px)").matches;
      const isDesktopFine = window.matchMedia(
        "(min-width: 1024px) and (hover: hover) and (pointer: fine)"
      ).matches;

      // G1 & G2: Skip GSAP hero tweens when deferHero is true (Home uses CSS-only keyframes)
      if (!deferHero) {
        const heroWords = root.querySelectorAll<HTMLElement>(
          "[data-motion-hero-h1] [data-motion-word]"
        );
        if (heroWords.length > 0) {
          gsap.set(heroWords, { yPercent: 100 });
        }

        const heroSupport = root.querySelectorAll<HTMLElement>("[data-motion-hero-support]");
        if (heroSupport.length > 0) {
          gsap.set(heroSupport, { opacity: 0, y: isMobile ? 12 : 16 });
        }

        // Hand off cleanly from pre-paint CSS class to GSAP inline transforms/opacity
        document.documentElement.classList.remove("ycn-motion-ready");

        if (heroWords.length > 0) {
          gsap.to(heroWords, {
            yPercent: 0,
            duration: isMobile ? 0.6 : 0.7,
            stagger: isMobile ? 0.04 : 0.05,
            ease: "power3.out",
            clearProps: "transform",
          });
        }

        if (heroSupport.length > 0) {
          gsap.to(heroSupport, {
            opacity: 1,
            y: 0,
            duration: 0.6,
            stagger: 0.08,
            delay: 0.25,
            ease: "power3.out",
            clearProps: "transform,opacity",
            onComplete: () => {
              heroSupport.forEach((el) => {
                el.dataset.motionRevealed = "true";
              });
            },
          });
        }
      }

      // G3: Section reveal
      const sections = root.querySelectorAll<HTMLElement>("[data-motion-section]");
      sections.forEach((sec) => {
        gsap.set(sec, { opacity: 0, y: isMobile ? 16 : 24 });
        gsap.to(sec, {
          opacity: 1,
          y: 0,
          duration: isMobile ? 0.5 : 0.7,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: sec,
            start: "top 85%",
            once: true,
          },
          onComplete: () => {
            sec.dataset.motionRevealed = "true";
          },
        });
      });

      // G4: Card stagger via ScrollTrigger.batch (batchMax: 8)
      const cards = gsap.utils.toArray<HTMLElement>("[data-motion-card]", root);
      if (cards.length > 0) {
        gsap.set(cards, { opacity: 0, y: isMobile ? 16 : 24 });
        ScrollTrigger.batch(cards, {
          batchMax: 8,
          start: "top 90%",
          once: true,
          onEnter: (batch) => {
            gsap.to(batch, {
              opacity: 1,
              y: 0,
              duration: 0.6,
              stagger: isMobile ? 0.05 : 0.07,
              ease: "power3.out",
              clearProps: "transform,opacity",
              onComplete: () => {
                (batch as HTMLElement[]).forEach((el) => {
                  el.dataset.motionRevealed = "true";
                });
              },
            });
          },
        });
      }

      // G6: Media reveal
      const media = root.querySelectorAll<HTMLElement>("[data-motion-media]");
      media.forEach((el) => {
        gsap.set(el, isMobile ? { opacity: 0 } : { opacity: 0, scale: 1.04 });
        gsap.to(el, {
          opacity: 1,
          scale: 1,
          duration: isMobile ? 0.4 : 0.8,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 85%",
            once: true,
          },
        });
      });

      // G5: Parallax (decorative background layers only, desktop + fine pointer only, max 2)
      if (isDesktopFine) {
        const parallaxLayers = Array.from(
          root.querySelectorAll<HTMLElement>("[data-motion-parallax]")
        ).slice(0, 2);
        parallaxLayers.forEach((layer) => {
          gsap.fromTo(
            layer,
            { yPercent: -8 },
            {
              yPercent: 8,
              ease: "none",
              scrollTrigger: {
                trigger: layer.parentElement ?? layer,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.5,
              },
            }
          );
        });
      }
    });

    // H10: Refresh ScrollTrigger after fonts are ready (wait max 300ms)
    if (typeof document !== "undefined" && document.fonts?.ready) {
      Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 300)),
      ]).then(() => {
        if (!cancelled) {
          ScrollTrigger.refresh();
        }
      });
    }

    return () => {
      cancelled = true;
      root.removeEventListener("focusin", onFocusIn);
      mm.revert();
    };
  }, [rootRef, deferHero, cinematic]);
}
