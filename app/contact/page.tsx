import Link from "next/link";
import type { Metadata } from "next";
import { Phone, MessageCircle, Mail, FileCheck, ArrowDown, ArrowRight } from "lucide-react";
import { ContactForm } from "@/components/ContactForm";
import { DIRECT_CHANNELS } from "@/lib/contact/channels";
import {
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  resolveContactFormMode,
} from "@/lib/contact/notices";
import styles from "@/components/inner/inner-pages.module.css";

export const metadata: Metadata = {
  title: "Start a Project",
  description:
    "Tell us what is slow, lost or difficult in your business today. We'll tell you plainly what could help and what it would cost, before you commit to anything.",
  alternates: {
    canonical: "https://ycnlabs.com/contact",
  },
};

const CHANNEL_ICONS = {
  call: Phone,
  whatsapp: MessageCircle,
  email: Mail,
} as const;

export default function ContactPage() {
  const formState = resolveContactFormMode();
  return (
    <div className={styles.pageWrap}>
      <header className={styles.hero}>
        <div className={styles.container}>
          <p className={styles.eyebrow}>YCN LABS / CONTACT</p>
          <h1>What&apos;s difficult in your business right now?</h1>
          <p className={styles.heroLead}>
            Tell us what is slow, lost or difficult in your business today. We&apos;ll tell you plainly what could help and what it would cost, before you commit to anything.
          </p>
          {formState.mode !== "production_unavailable" && (
            <a className={styles.formJump} href="#first-question">
              ENQUIRY FORM <ArrowDown size={16} aria-hidden="true" />
            </a>
          )}
        </div>
      </header>

      <div className={styles.container}>
        <div className={styles.contactGrid}>
          {/* Left Column: Direct channels and reassurance */}
          <div>
            {formState.mode !== "production_unavailable" && (
              <div className={styles.infoBox} style={{ marginBottom: "20px" }}>
                <span className={styles.eyebrow}>WHAT HAPPENS NEXT</span>
                <h2 style={{ fontFamily: "var(--font-space-grotesk)", fontSize: "1.3rem", margin: "4px 0 10px" }}>
                  What happens after I send this?
                </h2>
                <p style={{ marginBottom: "12px" }}>
                  We read it ourselves and reply by email.
                </p>
                <div style={{ display: "grid", gap: "10px", marginTop: "16px" }}>
                  <div style={{ display: "flex", gap: "10px", alignItems: "flex-start", fontSize: "0.88rem" }}>
                    <FileCheck size={16} strokeWidth={2} style={{ color: "var(--action-blue)", marginTop: "2px", flexShrink: 0 }} aria-hidden="true" />
                    <span>We discuss scope and send a written quote before anyone commits to anything.</span>
                  </div>
                </div>
              </div>
            )}

            <section aria-labelledby="direct-channels-heading">
              <h2 id="direct-channels-heading" style={{ fontFamily: "var(--font-space-grotesk)", fontSize: "1.2rem", margin: "0 0 12px" }}>
                Prefer to talk directly?
              </h2>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "10px" }}>
                {DIRECT_CHANNELS.map(({ kind, label, value, href, external }) => {
                  const Icon = CHANNEL_ICONS[kind];
                  return (
                    <li key={label}>
                    <a
                      href={href}
                      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        padding: "14px 18px",
                        borderRadius: "12px",
                        border: "1px solid var(--border-subtle)",
                        background: "var(--bg-surface)",
                        textDecoration: "none",
                        color: "inherit",
                        minHeight: "56px",
                      }}
                    >
                      <Icon size={18} strokeWidth={2} style={{ color: "var(--action-blue)", flexShrink: 0 }} aria-hidden="true" />
                      <div style={{ display: "flex", flexDirection: "column" }}>
                        <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>{label}</span>
                        <strong style={{ fontSize: "0.95rem" }}>{value}</strong>
                      </div>
                    </a>
                  </li>
                  );
                })}
              </ul>
              <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: "16px" }}>
                Based in Hyderabad, India, working with businesses across India.
              </p>
            </section>

            <section
              aria-labelledby="start-project-card-heading"
              data-testid="contact-start-brief-card"
              style={{
                marginTop: "24px",
                padding: "20px",
                borderRadius: "16px",
                border: "1px solid var(--border-subtle)",
                background: "var(--bg-surface)",
              }}
            >
              <h2
                id="start-project-card-heading"
                style={{ fontFamily: "var(--font-space-grotesk)", fontSize: "1.15rem", margin: "0 0 8px" }}
              >
                Planning a project?
              </h2>
              <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", margin: "0 0 14px", lineHeight: 1.55 }}>
                Answer a few quick questions, mostly by tapping, so we understand what you need before we reply.
              </p>
              <Link
                href="/start"
                data-testid="contact-to-start-link"
                className="inline-flex items-center gap-2 font-semibold text-sm text-[var(--action-blue)] hover:underline min-h-[44px] py-2"
              >
                <span>Start a project brief</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </section>
          </div>

          {/* Right Column: Working Contact Form */}
          <div
            style={{
              border: "1px solid var(--border-subtle)",
              borderRadius: "20px",
              background: "var(--bg-surface)",
              padding: "28px",
            }}
          >
            <div style={{ marginBottom: "16px" }}>
              <span className={styles.eyebrow}>ENQUIRY FORM</span>
            </div>
            {formState.mode === "production_unavailable" ? (
              <div
                role="status"
                aria-live="polite"
                data-testid="contact-form-unavailable"
                className="p-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] leading-relaxed"
              >
                <p>{PRODUCTION_FORM_UNAVAILABLE_MESSAGE}</p>
              </div>
            ) : (
              <ContactForm
                mode={formState.mode}
                isPreview={formState.mode === "preview"}
                noticeVersion={formState.noticeVersionId}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
