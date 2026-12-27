import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomepageR2 } from "@/components/r2/HomepageR2";
import { Footer } from "@/components/Footer";
import AboutPage from "@/app/about/page";
import CreditsPage from "@/app/credits/page";
import { GUIDE_PRICES } from "@/lib/guide-prices";

const home = renderToStaticMarkup(<HomepageR2 />);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("LAUNCH-ADD-01", () => {
  it("credits the portrait and links to the studio from both locations", () => {
    expect(text(renderToStaticMarkup(<CreditsPage />))).toContain(
      "Founder portrait: studio photograph of Yaseen Sayyad, with some AI-assisted edits."
    );
    for (const [element, label] of [[<AboutPage key="about" />, "YCN Labs on Instagram"], [<Footer key="footer" />, "Instagram"]] as const) {
      const links = renderToStaticMarkup(element).match(/<a [^>]*href="https:\/\/www\.instagram\.com\/ycn\.labs\/"[^>]*>[^<]+<\/a>/g);
      expect(links).toHaveLength(1);
      expect(links![0]).toContain('target="_blank"');
      expect(links![0]).toContain('rel="noopener noreferrer"');
      expect(text(links![0])).toBe(label);
    }
  });

  it("keeps the static mid-page action after the maintenance note and before How we work", () => {
    const services = home.split('id="what-we-build"')[1].split("</section>")[0];
    expect(services.match(/class="ycnr-offer"/g)).toHaveLength(6);
    expect(text(services)).toMatch(/under an agreed scope\. Seen something close to what you need\? Start a Project$/);
    expect(services.split("Seen something close to what you need?")[1]).toMatch(/<a [^>]*href="\/start"[^>]*>Start a Project/);
  });

  it("places the approved meaning between the existing steps and founder sections", () => {
    const ids = Array.from(home.matchAll(/<section [^>]*id="([^"]+)"/g), match => match[1]);
    const index = ids.indexOf("how-it-works");
    expect(ids.slice(index, index + 3)).toEqual(["how-it-works", "story", "why-ycn"]);
    const story = home.split('id="story"')[1].split("</section>")[0];
    expect(story).not.toContain("data-motion");
    expect(text(story.slice(story.indexOf(">") + 1))).toBe(
      "YCN Labs What does YCN stand for? For us, Your Clear Next step. A small business rarely needs a big technology plan. It needs to know what to do next: fix the website, stop missing enquiries, or get one repeated task off someone's hands. So every conversation with us is meant to end the same way: with one clear next step, in plain words, that you are free to take or leave."
    );
  });

  it("reads the three guide prices from one source and keeps the reply commitments", () => {
    const answers = Array.from(home.matchAll(/<details>([\s\S]*?)<\/details>/g), match => text(match[1]));
    expect(answers).toHaveLength(6);
    const { businessWebsite, onlineStore, webApp } = GUIDE_PRICES;
    expect(answers[1]).toBe([
      "What does it cost?",
      "Business website: from ₹" + businessWebsite.toLocaleString("en-IN"),
      "Online store: from ₹" + onlineStore.toLocaleString("en-IN"),
      "Web app, CRM or admin system: from ₹" + webApp.toLocaleString("en-IN"),
      "Automation and larger work: quoted after we talk.",
      "These are guide prices, not a quote. Domain, hosting, paid third-party services and content writing are extra unless your quote includes them. You get a written quote in rupees before work starts.",
    ].join(" "));
    expect(answers[5]).toMatch(/^How soon will I hear back\?.*Business days are Monday to Friday\.$/);
    expect(text(home.split('id="start"')[1])).toContain("We reply within one business day on WhatsApp and two by email.");
  });
});
