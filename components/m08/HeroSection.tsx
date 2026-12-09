import React from 'react';
import Link from 'next/link';
import { HeroDeviceVisual } from './HeroDeviceVisual';
import { MotionHeroWords } from '@/components/motion/MotionPrimitives';
import styles from './HeroSection.module.css';

export function HeroSection() {
  return (
    <section aria-labelledby="hero-title" className={styles.heroWrap}>
      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <h1 id="hero-title" tabIndex={-1} data-motion-hero-h1>
            <MotionHeroWords text="Websites that earn trust." />
            <span className={styles.accent}>
              <MotionHeroWords text="Software that saves time." />
            </span>
          </h1>
          <p className={styles.heroLead} data-motion-hero-support>
            We turn business problems into digital products that help customers act, teams work clearly, and the business keep moving.
          </p>
          <div className={styles.ctas} data-motion-hero-support>
            <Link className={`${styles.btn} ${styles.btnPrimary} ycn-v2-cta`} href="/contact" prefetch={false}>
              Start a Project <span aria-hidden="true" className="ycn-v2-arrow">↗</span>
            </Link>
            <Link className={`${styles.btn} ycn-v2-cta`} href="/what-we-solve" prefetch={false}>
              See what we solve <span aria-hidden="true" className="ycn-v2-arrow">→</span>
            </Link>
          </div>
          <p className={styles.reassure} data-motion-hero-support>You don’t need a technical brief to start.</p>
          <p className={styles.heroInvite} data-motion-hero-support>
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
