import { describe, it, expect, beforeEach, afterEach } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

describe("Post-Merge SEO: robots.ts & sitemap.ts fail-safe behavior", () => {
  const originalSiteEnv = process.env.NEXT_PUBLIC_SITE_ENV;
  const originalEnv = process.env.NEXT_PUBLIC_ENV;
  const originalNodeEnv = process.env.NODE_ENV;
  const envMutable = process.env as Record<string, string | undefined>;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SITE_ENV;
    delete process.env.NEXT_PUBLIC_ENV;
    envMutable.NODE_ENV = originalNodeEnv;
  });

  afterEach(() => {
    if (originalSiteEnv !== undefined) {
      process.env.NEXT_PUBLIC_SITE_ENV = originalSiteEnv;
    } else {
      delete process.env.NEXT_PUBLIC_SITE_ENV;
    }
    if (originalEnv !== undefined) {
      process.env.NEXT_PUBLIC_ENV = originalEnv;
    } else {
      delete process.env.NEXT_PUBLIC_ENV;
    }
    envMutable.NODE_ENV = originalNodeEnv;
  });

  describe("Non-production / Staging / Unset Environment (Fail-Safe)", () => {
    it("disallows all crawlers from '/' and does not advertise production sitemap in robots.ts", () => {
      const res = robots();
      const rules = Array.isArray(res.rules) ? res.rules[0] : res.rules;

      expect(rules.userAgent).toBe("*");
      expect(rules.disallow).toBe("/");
      expect(res.sitemap).toBeUndefined();
    });

    it("returns an empty sitemap in staging so non-production builds do not advertise indexing URLs", () => {
      process.env.NEXT_PUBLIC_SITE_ENV = "staging";
      const entries = sitemap();
      expect(entries).toEqual([]);
    });

    it("returns an empty sitemap when site environment is completely unset", () => {
      delete process.env.NEXT_PUBLIC_SITE_ENV;
      delete process.env.NEXT_PUBLIC_ENV;
      const entries = sitemap();
      expect(entries).toEqual([]);
    });

    it("fails closed in robots.ts and returns an empty sitemap when NEXT_PUBLIC_SITE_ENV is unset/empty even if legacy NEXT_PUBLIC_ENV='production'", () => {
      delete process.env.NEXT_PUBLIC_SITE_ENV;
      process.env.NEXT_PUBLIC_ENV = "production";
      envMutable.NODE_ENV = "production";

      const res = robots();
      const rules = Array.isArray(res.rules) ? res.rules[0] : res.rules;
      expect(rules.userAgent).toBe("*");
      expect(rules.disallow).toBe("/");
      expect(res.sitemap).toBeUndefined();
      expect(sitemap()).toEqual([]);

      process.env.NEXT_PUBLIC_SITE_ENV = "";
      expect(sitemap()).toEqual([]);
    });

    it("does not expose /blog or approved articles in sitemap when NODE_ENV=development even if NEXT_PUBLIC_SITE_ENV=production", () => {
      envMutable.NODE_ENV = "development";
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
      const urls = sitemap().map((e) => e.url);
      expect(urls).toContain("https://ycnlabs.com");
      expect(urls).not.toContain("https://ycnlabs.com/blog");
      expect(urls).not.toContain("https://ycnlabs.com/blog/before-you-rebuild-your-business-website");
    });
  });

  describe("Explicit Production Environment (NODE_ENV=production & NEXT_PUBLIC_SITE_ENV=production)", () => {
    beforeEach(() => {
      envMutable.NODE_ENV = "production";
      process.env.NEXT_PUBLIC_SITE_ENV = "production";
    });

    it("allows '/' and disallows only '/api/' without disallowing '/_next/'", () => {
      const res = robots();
      const rules = Array.isArray(res.rules) ? res.rules[0] : res.rules;

      expect(rules.userAgent).toBe("*");
      expect(rules.allow).toBe("/");
      expect(rules.disallow).toEqual(["/api/"]);
      expect(rules.disallow).not.toContain("/_next/");
      expect(res.sitemap).toBe("https://ycnlabs.com/sitemap.xml");
    });

    it("includes canonical routes plus approved blog routes only, excluding drafts and unpublished sections", () => {
      const entries = sitemap();
      const urls = entries.map((e) => e.url);

      const expected = [
        "https://ycnlabs.com",
        "https://ycnlabs.com/what-we-solve",
        "https://ycnlabs.com/work",
        "https://ycnlabs.com/work/ycn-labs-website",
        "https://ycnlabs.com/work/service-business-website",
        "https://ycnlabs.com/work/request-workspace",
        "https://ycnlabs.com/work/quotation-builder",
        "https://ycnlabs.com/how-we-work",
        "https://ycnlabs.com/engineering",
        "https://ycnlabs.com/about",
        "https://ycnlabs.com/contact",
        "https://ycnlabs.com/start",
        "https://ycnlabs.com/credits",
        "https://ycnlabs.com/privacy",
        "https://ycnlabs.com/terms",
        "https://ycnlabs.com/blog",
        "https://ycnlabs.com/blog/before-you-rebuild-your-business-website",
      ];

      expect(new Set(urls).size).toBe(expected.length);
      expect(urls).toEqual(expected);

      // Remaining drafts and unapproved routes remain excluded
      expect(urls).not.toContain("https://ycnlabs.com/blog/from-whatsapp-enquiries-to-a-clear-workflow");
      expect(urls).not.toContain("https://ycnlabs.com/blog/does-your-business-need-a-website-or-web-app");
      expect(urls).not.toContain("https://ycnlabs.com/blog/questions-before-hiring-a-website-developer");
      expect(urls).not.toContain("https://ycnlabs.com/gallery");
      expect(urls).not.toContain("https://ycnlabs.com/updates");
      expect(urls).not.toContain("https://ycnlabs.com/m08-preview");
    });

    it("omits lastModified entirely and does not invent timestamps", () => {
      const entries = sitemap();
      for (const entry of entries) {
        expect(entry).not.toHaveProperty("lastModified");
      }
    });
  });
});
