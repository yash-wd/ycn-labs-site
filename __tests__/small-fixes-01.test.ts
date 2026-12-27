import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import React from "react";
import { renderToString } from "react-dom/server";
import ContactPage from "@/app/contact/page";

// YCN-SMALL-FIXES-01 (Owner approval 9 Nov 2026): public defects from the UI/UX audit.
const read = (...p: string[]) => fs.readFileSync(path.join(process.cwd(), ...p), "utf-8");

describe("YCN-SMALL-FIXES-01", () => {
  it("Work page no longer prints the internal docs path", () => {
    const work = read("app", "work", "page.tsx");
    expect(work).not.toContain("docs/YCN_CLAIMS_AND_PROOF.md");
    expect(work).toContain("We publish work when the scope, stage and evidence are clear.");
  });

  it("Footer uses the same logo pairing as the Header (dark letters on light, white letters on dark)", () => {
    const footer = read("components", "Footer.tsx");
    const light = footer.indexOf('src="/brand/full-v1.1.0/web/logo-light-720.webp"');
    const dark = footer.indexOf('src="/brand/full-v1.1.0/web/logo-dark-720.webp"');
    expect(light).toBeGreaterThan(-1);
    expect(dark).toBeGreaterThan(-1);
    expect(footer.slice(light, dark)).toContain('className="object-contain block dark:hidden"');
    expect(footer.slice(dark)).toContain('className="object-contain hidden dark:block"');
  });

  it("Footer captions meet 4.5:1 in dark theme (slate-400 instead of slate-500)", () => {
    const footer = read("components", "Footer.tsx");
    expect(footer).not.toContain("dark:text-slate-500");
    expect((footer.match(/text-slate-500 dark:text-slate-400/g) || []).length).toBe(2);
  });

  it("contact form errors are readable in light theme, announced, and linked to every validated field", () => {
    const form = read("components", "ContactForm.tsx");
    const optionGroup = read("components", "contact", "FormOptionGroup.tsx");
    expect(form).not.toMatch(/className="text-xs text-rose-400/);
    expect((form.match(/className="text-xs text-status-error/g) || []).length).toBe(3);
    expect(optionGroup).toContain('className="text-xs text-status-error');
    for (const errId of ["message-error", "name-error", "email-error"]) {
      expect(form).toContain(`id="${errId}"`);
      expect(form).toContain(`"${errId}"`);
    }
    expect(form).toContain('"topic-error"');
    expect(form).not.toMatch(/rose-|emerald-/);
    expect(form).toContain("role=\"alert\"");

    const prev = process.env.NEXT_PUBLIC_SITE_ENV;
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    try {
      const html = renderToString(React.createElement(ContactPage));
      for (const fieldId of ["message", "name", "email"]) {
        expect(html).toContain(`id="${fieldId}"`);
        expect(html).toContain(`aria-invalid="false"`);
      }
      const describedMatches = form.match(/aria-describedby=\{fieldErrors\.\w+ \? "[\w]+-error" : undefined\}/g) || [];
      expect(describedMatches).toHaveLength(3);
    } finally {
      if (prev !== undefined) process.env.NEXT_PUBLIC_SITE_ENV = prev;
      else delete process.env.NEXT_PUBLIC_SITE_ENV;
    }
  });

  it("contact option groups use native fieldset/legend and expose checked state", () => {
    const optionGroup = read("components", "contact", "FormOptionGroup.tsx");
    expect(optionGroup).toContain("<fieldset");
    expect(optionGroup).toContain("<legend");
    expect(optionGroup).toContain("checked={isChecked}");
  });
});
