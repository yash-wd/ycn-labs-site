import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SituationExplorer } from "@/components/inner/SituationExplorer";
import { getPublishedArticle } from "@/lib/ycn-growth-content";
import { MotionHeroWords, MotionPageScope } from "@/components/motion/MotionPrimitives";
import styles from "@/components/inner/inner-pages.module.css";

export const metadata: Metadata = {
  title: "What We Solve — YCN Labs",
  description:
    "Pick the business problem that sounds familiar. We build websites, web apps, automation, admin systems, online stores and learning platforms.",
  alternates: {
    canonical: "https://ycnlabs.com/what-we-solve",
  },
};

export default function WhatWeSolvePage() {
  const quietWebsiteGuide = getPublishedArticle("before-you-rebuild-your-business-website");

  return (
    <MotionPageScope className={styles.pageWrap}>
      <header className={styles.hero}>
        <div className={styles.container}>
          <p className={styles.eyebrow} data-motion-hero-support>YCN LABS / WHAT WE SOLVE</p>
          <h1 data-motion-hero-h1>
            <MotionHeroWords text="Which part of your business is harder than it should be?" />
          </h1>
          <p className={styles.heroLead} data-motion-hero-support>
            You don&apos;t need to know what to ask for. Pick the situation that sounds familiar.
          </p>
        </div>
      </header>

      <div className={styles.container}>
        <SituationExplorer
          quietWebsiteGuideHref={quietWebsiteGuide ? `/blog/${quietWebsiteGuide.slug}` : undefined}
        />

        {/* Decision Triad: A page, a shared sheet, or custom software? */}
        <section className={styles.decisionGuide} aria-labelledby="decision-guide-heading" data-motion-section>
          <h2 id="decision-guide-heading">A page, a shared sheet, or custom software?</h2>
          <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: "0.95rem" }}>
            The right tool depends on your team size, request volume, and where errors hurt the most:
          </p>
          <div className={styles.decisionCols}>
            <div className={`${styles.decisionCol} ycn-v1-card`} data-motion-card>
              <h3>A clear page</h3>
              <p>
                Best when information already exists but customers can&apos;t find it. Answering pricing, timing, and location upfront stops repetitive calls without building software.
              </p>
            </div>
            <div className={`${styles.decisionCol} ycn-v1-card`} data-motion-card>
              <h3>A shared spreadsheet</h3>
              <p>
                Best when handling fewer than 10 enquiries a week and one person manages follow-up. A well-organized, shared sheet is often all you need before custom tooling.
              </p>
            </div>
            <div className={`${styles.decisionCol} ycn-v1-card`} data-motion-card>
              <h3>Custom software</h3>
              <p>
                Best when multiple people need distinct roles, records change frequently across systems, or manual copying mistakes cost actual revenue and customer trust.
              </p>
            </div>
          </div>
        </section>

        {/* Closing Action */}
        <section className={styles.ctaBand} aria-labelledby="solve-cta-heading" data-motion-section>
          <div>
            <h2 id="solve-cta-heading">
              Sometimes the answer is a better spreadsheet.
              <br />
              We&apos;ll tell you when it is.
            </h2>
            <p>
              Tell us what is happening today in your business. We will suggest a practical first step.
            </p>
          </div>
          <Link href="/contact" className={`${styles.ctaButton} ycn-v2-cta`}>
            Start a Project <ArrowUpRight size={16} strokeWidth={2} className="ycn-v2-arrow" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </MotionPageScope>
  );
}
