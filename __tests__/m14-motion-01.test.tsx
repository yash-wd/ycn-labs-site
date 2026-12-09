import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { isMotionEnabled } from "@/lib/motion/config";
import { MotionHeroWords } from "@/components/motion/MotionPrimitives";

const ROOT = process.cwd();

describe("YCN-FULL-V1-M14-MOTION-01", () => {
  const origEnv = process.env.NEXT_PUBLIC_MOTION_ENABLED;

  afterEach(() => {
    if (origEnv === undefined) {
      delete process.env.NEXT_PUBLIC_MOTION_ENABLED;
    } else {
      process.env.NEXT_PUBLIC_MOTION_ENABLED = origEnv;
    }
  });

  it("R2 / T7: NEXT_PUBLIC_MOTION_ENABLED defaults off and renders plain h1 text", () => {
    delete process.env.NEXT_PUBLIC_MOTION_ENABLED;
    expect(isMotionEnabled()).toBe(false);
    expect(renderToStaticMarkup(React.createElement(MotionHeroWords, { text: "Hello world" }))).toBe("Hello world");

    process.env.NEXT_PUBLIC_MOTION_ENABLED = "false";
    expect(isMotionEnabled()).toBe(false);

    process.env.NEXT_PUBLIC_MOTION_ENABLED = "true";
    expect(isMotionEnabled()).toBe(true);
    const html = renderToStaticMarkup(React.createElement(MotionHeroWords, { text: "Hello world" }));
    expect(html).toContain('data-motion-word="true"');
    expect(html).not.toContain("aria-hidden");
  });

  it("H3/H4/H5/H8/H10: motion hook uses matchMedia, focusin guard, cleanup, and zero storage writes", () => {
    const src = fs.readFileSync(path.join(ROOT, "lib/motion/use-page-motion.ts"), "utf8");
    expect(src).toContain('mm.add("(prefers-reduced-motion: no-preference)"');
    expect(src).toContain('root.addEventListener("focusin", onFocusIn)');
    expect(src).toContain("mm.revert()");
    expect(src).toContain("ScrollTrigger.refresh()");
    expect(src).not.toContain("localStorage");
    expect(src).not.toContain("sessionStorage");
    expect(src).not.toContain("document.cookie");
  });

  it("Spec tokens & V1-V3: globals.css defines type scale, hover media query, and reduced-motion rules", () => {
    const css = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    expect(css).toContain("--type-display:");
    expect(css).toContain("--type-kicker:");
    expect(css).toContain(".ycn-v1-card");
    expect(css).toContain(".ycn-v2-cta");
    expect(css).toContain(".ycn-v3-link");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("N13: LegalStatusBadge documents font-mono resolution", () => {
    const src = fs.readFileSync(path.join(ROOT, "components/legal/LegalStatusBadge.tsx"), "utf8");
    expect(src).toContain("N13");
    expect(src).toContain("Inter");
  });

  it("M1: layout.tsx gates pre-paint script on isMotionEnabled() with 1500ms failsafe", () => {
    const layout = fs.readFileSync(path.join(ROOT, "app/layout.tsx"), "utf8");
    const css = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");
    expect(layout).toContain("isMotionEnabled()");
    expect(layout).toContain("ycn-motion-ready");
    expect(layout).toContain("1500");
    expect(css).toContain("html.ycn-motion-ready [data-motion-hero-h1] [data-motion-word]");
  });

  it("Navigation: /gallery is hidden from Header, Footer, and sitemap and stays noindex", () => {
    const header = fs.readFileSync(path.join(ROOT, "components/Header.tsx"), "utf8");
    const footer = fs.readFileSync(path.join(ROOT, "components/Footer.tsx"), "utf8");
    const sitemap = fs.readFileSync(path.join(ROOT, "app/sitemap.ts"), "utf8");
    const gallery = fs.readFileSync(path.join(ROOT, "app/gallery/page.tsx"), "utf8");
    expect(header).not.toContain('"/gallery"');
    expect(footer).not.toContain('"/gallery"');
    expect(sitemap).not.toContain('"/gallery"');
    expect(gallery).toContain("index: false");
  });
});
