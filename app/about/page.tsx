import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, CheckCircle2, ShieldCheck, FileText, Scale } from "lucide-react";
import { MotionHeroWords, MotionPageScope } from "@/components/motion/MotionPrimitives";
import styles from "@/components/inner/inner-pages.module.css";

export const metadata: Metadata = {
  title: "About — YCN Labs",
  description:
    "The work has someone accountable behind it. Learn about YCN Labs, our founder-led approach, and our working commitments.",
  alternates: {
    canonical: "https://ycnlabs.com/about",
  },
};

const FOUNDER_PHOTO = "/founder/yaseen-320.webp";

const PRINCIPLES = [
  {
    icon: FileText,
    title: "Scope before code",
    desc: "We write the scope before the code. Know exactly what is included and agreed before development begins.",
  },
  {
    icon: ShieldCheck,
    title: "Clear ownership from the start",
    desc: "Before work starts, the agreement sets out plainly what you own and what is licensed.",
  },
  {
    icon: CheckCircle2,
    title: "Concepts are labelled as concepts",
    desc: "We do not present concept demonstrations as client case studies or claim unproven marketing results.",
  },
  {
    icon: Scale,
    title: "Advice before sales",
    desc: "We would rather lose a job than oversell it. If a shared spreadsheet or an existing tool is enough, we say so.",
  },
];

export default function AboutPage() {
  return (
    <MotionPageScope className={styles.pageWrap}>
      <header className={styles.hero}>
        <div className={styles.container}>
          <p className={styles.eyebrow} data-motion-hero-support>YCN LABS / ABOUT</p>
          <h1 data-motion-hero-h1>
            <MotionHeroWords text="The work has someone accountable behind it." />
          </h1>
          <p className={styles.heroLead} data-motion-hero-support>
            YCN Labs is an independent software and web studio built around clear conversations, useful design and maintainable delivery.
          </p>
        </div>
      </header>

      <div className={styles.container}>
        {/* Founder & Studio Sections */}
        <div className={styles.splitPanels}>
          <div className={`${styles.infoBox} ycn-v1-card`} data-motion-card>
            <span className={styles.eyebrow}>FOUNDER</span>
            <h2 id="founder-heading" style={{ fontFamily: "var(--font-space-grotesk)", fontSize: "1.4rem", margin: "4px 0 12px" }}>
              Yaseen
            </h2>
            <p style={{ marginBottom: "14px" }}>
              You can call me Yash. I started YCN Labs to help small and growing businesses in India build websites and web applications that fit the way they work. You don’t need a technical brief to talk to me. Tell me where an enquiry gets missed or what you keep doing by hand, and we’ll work out what’s worth building first.
            </p>
            <picture className="mt-5 block aspect-[4/5] w-full max-w-[320px] overflow-hidden rounded-[14px]">
              <source
                type="image/webp"
                srcSet={`${FOUNDER_PHOTO} 1x, /founder/yaseen-640.webp 2x, /founder/yaseen-960.webp 3x`}
              />
              <Image unoptimized className="h-full w-full object-cover" src={FOUNDER_PHOTO} width={320} height={400} alt="Yaseen Sayyad, founder of YCN Labs" />
            </picture>
            <a
              className="mt-2 inline-flex min-h-11 items-center text-[var(--link-text)] underline underline-offset-4 hover:decoration-2 active:opacity-80"
              href="https://www.instagram.com/ycn.labs/"
              target="_blank"
              rel="noopener noreferrer"
            >
              YCN Labs on Instagram
            </a>
          </div>

          <div className={`${styles.infoBox} ycn-v1-card`} data-motion-card>
            <span className={styles.eyebrow}>STUDIO STRUCTURE</span>
            <h2 style={{ fontFamily: "var(--font-space-grotesk)", fontSize: "1.4rem", margin: "4px 0 12px" }}>
              Founder-led studio
            </h2>
            <p style={{ marginBottom: "14px" }}>
              YCN Labs is a founder-led studio. The founder leads every project. When a project needs more hands, we will bring in others to help, and you will be told who is doing what before work starts. Whoever helps, the founder stays accountable for the work.
            </p>
            <p>You communicate directly with the person responsible for the delivery. There are no account managers in the middle.</p>
            <p style={{ marginTop: "14px", fontSize: "0.88rem", color: "var(--text-secondary)" }}>
              We care about clarity on the surface and engineering discipline underneath. We do not present concepts as client work or future capabilities as services already proven.
            </p>
          </div>
        </div>

        {/* Operating Principles */}
        <section style={{ marginTop: "50px" }} aria-labelledby="principles-heading" data-motion-section>
          <small className={styles.eyebrow}>HOW WE OPERATE</small>
          <h2 id="principles-heading" style={{ fontFamily: "var(--font-space-grotesk)", fontSize: "1.8rem", letterSpacing: "-0.03em", margin: "6px 0 24px" }}>
            Four commitments we make to every client
          </h2>
          <div className={styles.engStudyGrid}>
            {PRINCIPLES.map((p) => {
              const Icon = p.icon;
              return (
                <div key={p.title} className={`${styles.proofItem} ycn-v1-card`} data-motion-card>
                  <div className={styles.proofHeader}>
                    <Icon size={18} strokeWidth={1.8} style={{ color: "var(--action-blue)" }} aria-hidden="true" />
                    <h3>{p.title}</h3>
                  </div>
                  <p>{p.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Closing Action */}
        <section className={styles.ctaBand} aria-labelledby="about-cta-heading" data-motion-section>
          <div>
            <h2 id="about-cta-heading">Tell us what you&apos;re trying to make easier.</h2>
            <p>
              A short description of where your day gets slowed down is all we need to start.
            </p>
          </div>
          <Link href="/start" className={`${styles.ctaButton} ycn-v2-cta`}>
            Start a Project <ArrowUpRight size={16} strokeWidth={2} className="ycn-v2-arrow" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </MotionPageScope>
  );
}
