import { isCinematicEnabled } from "@/lib/motion/config";
import React from 'react';
import { ReviewText } from '@/components/r2/FounderPreview';
import Link from 'next/link';
import { HeroDeviceVisual } from './HeroDeviceVisual';
import styles from './HeroSection.module.css';

export function HeroSection() {
  return (
    <section aria-labelledby="hero-title" className={styles.heroWrap} data-motion-css-hero>
      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1 id="hero-title" tabIndex={-1}>
            {isCinematicEnabled() ? <span>Websites that earn trust.</span> : "Websites that earn trust."}
            <span className={styles.accent}>Software that saves time.</span>
          </h1>
          <p className={styles.heroLead} data-motion-hero-support style={{ "--support-index": 0 } as React.CSSProperties}>
            <ReviewText
              original="We turn business problems into digital products that help customers act, teams work clearly, and the business keep moving."
              revised="We build websites, web apps and automation for small and growing businesses in India, to help you miss fewer enquiries and do less work by hand."
            />
          </p>
          <div className={styles.ctas} data-motion-hero-support style={{ "--support-index": 1 } as React.CSSProperties}>
            <Link className={`${styles.btn} ${styles.btnPrimary} ycn-v2-cta`} href="/contact" prefetch={false}>
              Start a Project <span aria-hidden="true" className="ycn-v2-arrow">↗</span>
            </Link>
            <Link className={`${styles.btn} ycn-v2-cta`} href="/what-we-solve" prefetch={false}>
              See what we solve <span aria-hidden="true" className="ycn-v2-arrow">→</span>
            </Link>
          </div>
          <p className={styles.reassure} data-motion-hero-support style={{ "--support-index": 2 } as React.CSSProperties}>You don’t need a technical brief to start.</p>
          <p className={styles.heroInvite} data-motion-hero-support style={{ "--support-index": 3 } as React.CSSProperties}>
            <a href="#showroom">Explore interactive examples ↓</a>
          </p>
        </div>

        <a
          className={styles.heroPreview}
          href="#showroom"
        >
          <HeroDeviceVisual />
        </a>
      </div>
    </section>
  );
}
