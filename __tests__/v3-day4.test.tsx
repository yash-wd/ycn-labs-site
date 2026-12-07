import { describe, it, expect, vi } from "vitest";
import React from "react";
import fs from "fs";
import path from "path";
import { renderToString } from "react-dom/server";

// YCN-V3-UI Day 4 (Owner approvals 12 Nov 2026): contact channels, status colours, Engineering intro.
vi.mock("next/navigation", () => ({ usePathname: () => "/contact", useSearchParams: () => new URLSearchParams() }));

import ContactPage from "@/app/contact/page";
import EngineeringPage from "@/app/engineering/page";

const read = (...p: string[]) => fs.readFileSync(path.join(process.cwd(), ...p), "utf-8");

describe("YCN-V3-UI Day 4", () => {
  const contact = renderToString(<ContactPage />);

  it("Contact keeps the ratified H1 and first-step paragraph", () => {
    expect(contact).toContain("What&#x27;s difficult in your business right now?");
    expect(contact).toContain(
      "Tell us what is slow, lost or difficult in your business today. We&#x27;ll tell you plainly what could help and what it would cost, before you commit to anything."
    );
    expect((contact.match(/<h1/g) || []).length).toBe(1);
  });

  it("offers call, WhatsApp and email with the Owner-approved number", () => {
    expect(contact).toContain('href="tel:+918341226694"');
    expect(contact).toContain('href="https://wa.me/918341226694"');
    expect(contact).toContain('href="mailto:hello@ycnlabs.com"');
    expect(contact).toContain("+91 83412 26694");
    expect(contact).toMatch(/href="https:\/\/wa\.me\/918341226694"[^>]*rel="noopener noreferrer"|rel="noopener noreferrer"[^>]*href="https:\/\/wa\.me\/918341226694"/);
  });

  it("makes no response-time promise on Contact", () => {
    // "ASAP (within 1 month)" is the customer's project timeline option, not a reply promise.
    expect(contact).not.toMatch(/(reply|respond|get back)[^.]{0,20}within|within \d+ (hours|business days)|business day/i);
  });

  it("contact form colours come from the status tokens, not raw palette classes", () => {
    const form = read("components", "ContactForm.tsx");
    expect(form).not.toMatch(/rose-|emerald-/);
    expect(form).toContain("text-status-error");
    expect(form).toContain("text-status-success");
  });

  it("form fields, FAQ questions and the Work link are at least 44 px tall (and every active-form input/select/textarea/button carries min-h-[44px])", () => {
    const form = read("components", "ContactForm.tsx");
    // Exact 7 fields: #whatHappensToday, #whatToChange, #name, #email, #company, #budget, #timeline (up from 5; #name and #email gained min-h-[44px]).
    expect((form.match(/min-h-\[44px\] px-3\.5 py-2\.5/g) || []).length).toBe(7);
    expect(read("app", "globals.css")).toMatch(/\.v3-faq summary \{[^}]*min-height: 44px/);
    expect(read("app", "work", "page.tsx")).toContain("inline-flex min-h-[44px]");

    const prev = process.env.NEXT_PUBLIC_SITE_ENV;
    process.env.NEXT_PUBLIC_SITE_ENV = "test";
    try {
      const html = renderToString(<ContactPage />);
      const formMatch = html.match(/<form[\s\S]*?<\/form>/);
      expect(formMatch).not.toBeNull();
      const formHtml = formMatch![0];
      // Every visible input, select, textarea, and button inside <form> must carry min-h-[44px]
      const controls = formHtml.match(/<(?:textarea|select|button|input)(?![^>]*type="(?:hidden|text)"[^>]*tabIndex="-1")[^>]*>/gi) ?? [];
      const interactiveControls = controls.filter(
        (tag) => !tag.includes('type="hidden"') && !tag.includes('aria-hidden="true"')
      );
      expect(interactiveControls.length).toBe(14); // 6 goal buttons + 2 textareas + 4 visible inputs + 1 select + 1 submit button
      for (const tag of interactiveControls) {
        expect(tag).toContain("min-h-[44px]");
      }
    } finally {
      if (prev !== undefined) process.env.NEXT_PUBLIC_SITE_ENV = prev;
      else delete process.env.NEXT_PUBLIC_SITE_ENV;
    }
  });

  it("Engineering intro uses the Owner-approved plain line", () => {
    const html = renderToString(<EngineeringPage />);
    expect(html).toContain(
      "Technical choices follow the actual problem. Here we explain how we choose technology, the practices behind this website, and how we check them before release."
    );
    expect(html).not.toContain("must not turn targets into claims");
  });
});
