import type { Metadata } from "next";
import { Phone, MessageCircle, Mail, FileCheck } from "lucide-react";
import { ContactForm } from "@/components/ContactForm";
import {
  PRODUCTION_FORM_UNAVAILABLE_MESSAGE,
  resolveContactFormMode,
} from "@/lib/contact/notices";
import { MotionHeroWords, MotionPageScope } from "@/components/motion/MotionPrimitives";
import styles from "@/components/inner/inner-pages.module.css";

export const metadata: Metadata = {
  title: "Start a Project — YCN Labs",
  description:
    "Tell us what is slow, lost or difficult in your business today. We'll tell you plainly what could help and what it would cost, before you commit to anything.",
  alternates: {
    canonical: "https://ycnlabs.com/contact",
  },
};

const CHANNELS = [
  { icon: Phone, label: "Call directly", value: "+91 83412 26694", href: "tel:+918341226694" },
  { icon: MessageCircle, label: "WhatsApp", value: "Chat on WhatsApp", href: "https://wa.me/918500098868", external: true },
  { icon: Mail, label: "Email", value: "hello@ycnlabs.com", href: "mailto:hello@ycnlabs.com" },
];

export default function ContactPage() {
  const formState = resolveContactFormMode();
  return (
    <div className={styles.pageWrap}>
      <MotionPageScope>
        <header className={styles.hero}>
          <div className={styles.container}>
            <p className={styles.eyebrow}>YCN LABS / CONTACT</p>
            <h1 data-motion-hero-h1>
              <MotionHeroWords text="What's difficult in your business right now?" />
            </h1>
            <p className={styles.heroLead}>
              Tell us what is slow, lost or difficult in your business today. We&apos;ll tell you plainly what could help and what it would cost, before you commit to anything.
            </p>
          </div>
        </header>
      </MotionPageScope>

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
                {CHANNELS.map(({ icon: Icon, label, value, href, external }) => (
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
                ))}
              </ul>
              <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: "16px" }}>
                Based in Hyderabad, India, working with businesses across India.
              </p>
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
              {formState.mode !== "production_unavailable" && (
                <p style={{ margin: "4px 0 0", fontSize: "0.88rem", color: "var(--text-secondary)", fontStyle: "italic" }}>
                  For example: enquiries come on WhatsApp and nobody knows who replied.
                </p>
              )}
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
