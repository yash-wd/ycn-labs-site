import type { Metadata } from "next";
import { LegalStatusBadge } from "@/components/legal/LegalStatusBadge";
import { isStaging } from "@/lib/env/staging";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy policy for YCN Labs.",
  robots: {
    index: !isStaging(),
    follow: true,
  },
  alternates: {
    canonical: "https://ycnlabs.com/privacy",
  },
};

const PRIVACY_SECTIONS: ReadonlyArray<{
  heading: string;
  blocks: ReadonlyArray<
    | { kind: "p"; text: string }
    | { kind: "ul"; items: ReadonlyArray<string> }
  >;
}> = [
  {
    heading: "1. Who we are",
    blocks: [
      {
        kind: "p",
        text: "YCN Labs is the trading name of Yaseen Sayyad, a sole proprietor based in Hyderabad, India. This policy explains how we handle personal information you share with us through this website or when you contact us directly.",
      },
      {
        kind: "p",
        text: "Questions about your information: privacy@ycnlabs.com.",
      },
    ],
  },
  {
    heading: "2. What we collect",
    blocks: [
      {
        kind: "p",
        text: "You can contact us through two forms on this website. In this policy, we call what you send through either form your enquiry.",
      },
      {
        kind: "p",
        text: "When you use our contact form, we collect:",
      },
      {
        kind: "ul",
        items: [
          "your name and email address;",
          "the topic you choose;",
          "your message.",
        ],
      },
      {
        kind: "p",
        text: "When you send a project brief, we collect:",
      },
      {
        kind: "ul",
        items: [
          "your name and email address;",
          "your answers about your type of business, the service, goals and features you are interested in, the number of pages, how ready your content is, your budget range and your timeline;",
          "any note you add.",
        ],
      },
      {
        kind: "p",
        text: "With each enquiry we also record a reference number, its status, whether our notification email was sent, when it was received and updated, and which version of this policy was shown to you.",
      },
      {
        kind: "p",
        text: "If you contact us directly by email, WhatsApp or phone, we receive what you send through that service.",
      },
      {
        kind: "p",
        text: "Like most websites, our hosting provider automatically records basic technical details of each visit, such as IP address, browser type and time, to run and secure the site.",
      },
      {
        kind: "p",
        text: "Our own code sets no cookies. Your browser stores a few settings on your device: your light or dark theme choice, and, until you close the tab, whether you paused the homepage animation and whether the opening animation has already played. These settings contain no personal information, and we don't receive them.",
      },
      {
        kind: "p",
        text: "We do not ask for passwords, payment details or other sensitive information. Please don't include them.",
      },
    ],
  },
  {
    heading: "3. Why we use it",
    blocks: [
      {
        kind: "p",
        text: "We use your enquiry only to:",
      },
      {
        kind: "ul",
        items: [
          "read and reply to it;",
          "prepare a quote or proposal if you ask for one;",
          "protect the forms from spam and abuse;",
          "keep a record of what you sent and which notice you saw, so we can show how we handled your information.",
        ],
      },
      {
        kind: "p",
        text: "We do not sell or rent your information. We do not send you marketing messages because you sent an enquiry. If we ever offer updates, we will ask you separately, and saying no will not affect your enquiry.",
      },
    ],
  },
  {
    heading: "4. Protecting the forms from abuse",
    blocks: [
      {
        kind: "p",
        text: "To limit repeated submissions, we turn your IP address into a one-way code using a secret key, and send only that code to our rate-limiting provider, which uses it to count submissions over one hour. We do not store your IP address with your enquiry.",
      },
      {
        kind: "p",
        text: "We also keep a one-way fingerprint of each submission so that an accidental repeat does not create a second enquiry. It is kept with your enquiry and deleted with it.",
      },
    ],
  },
  {
    heading: "5. Who receives it",
    blocks: [
      {
        kind: "p",
        text: "We use these service providers. Each receives only what it needs:",
      },
      {
        kind: "ul",
        items: [
          "Netlify: hosts this website, processes the forms and keeps standard request logs.",
          "Neon: our database, which stores your enquiry.",
          "Upstash: rate limiting. It receives only one-way codes, never the content of your enquiry.",
          "Resend: sends us a notification of your enquiry and tries to send you a short confirmation. If that email fails, your enquiry is still saved.",
          "Zoho Mail: our business mailbox, where notifications, replies to our confirmation email and your direct emails arrive.",
          "WhatsApp (Meta): only if you choose to contact us on WhatsApp.",
        ],
      },
      {
        kind: "p",
        text: "Some of this processing happens outside India. The forms run in the United States, the database and rate limiting run in Singapore, and emails are sent from Japan. Our mailbox is in India. Netlify may keep its request logs in other countries.",
      },
      {
        kind: "p",
        text: "We do not share your information with anyone else unless the law requires it.",
      },
    ],
  },
  {
    heading: "6. How long we keep it",
    blocks: [
      {
        kind: "ul",
        items: [
          "Enquiries: we do not delete enquiries automatically or on a fixed schedule. We keep them until you ask us to delete them, or until we delete them ourselves because we no longer need them.",
          "If you ask us to delete your enquiry, email privacy@ycnlabs.com and we will delete it, unless the law requires us to keep it.",
          "If you become a client, the records needed for the project, the agreement and tax are kept separately, for as long as the law requires.",
          "The record of which policy version you saw, and the technical records that link your submission to your enquiry, are kept with your enquiry and deleted with it, unless the law requires us to keep them longer.",
          "Backups: our database provider keeps recovery copies for 6 hours, and we keep one copy of the database that we replace every week. After we delete an enquiry, it may remain in these copies for up to about 7 days, until they are replaced.",
          "Security and access logs are kept for the period the law requires.",
          "Your theme choice stays in your browser until you clear it. The two animation settings are removed when you close the tab.",
        ],
      },
    ],
  },
  {
    heading: "7. How we protect it",
    blocks: [
      {
        kind: "p",
        text: "Only YCN Labs and the service providers listed above can access enquiries. Our accounts with these providers are protected by two-step login. Information sent through this website travels over an encrypted connection (HTTPS). If a security breach affects your information, we will tell you and the authorities as the law requires.",
      },
    ],
  },
  {
    heading: "8. Your rights",
    blocks: [
      {
        kind: "p",
        text: "You can ask us to:",
      },
      {
        kind: "ul",
        items: [
          "tell you what information we hold about you and who we shared it with;",
          "correct, complete or update it;",
          "delete it, unless the law requires us to keep it;",
          "stop using it. You can withdraw your agreement as easily as you gave it, by email.",
        ],
      },
      {
        kind: "p",
        text: "You can also name someone to act for you if you die or cannot act yourself.",
      },
      {
        kind: "p",
        text: "Email privacy@ycnlabs.com from the address you used in your enquiry. We may ask you to confirm the request from that address. We reply within the time limits set by law.",
      },
    ],
  },
  {
    heading: "9. Grievance Officer and complaints",
    blocks: [
      {
        kind: "p",
        text: "Grievance Officer: Yaseen Sayyad, privacy@ycnlabs.com. We resolve complaints about how we handle your information within the time limits set by law.",
      },
      {
        kind: "p",
        text: "If you are not satisfied with our response, you can complain to the Data Protection Board of India once the Digital Personal Data Protection Act, 2023 gives it that role (from 13 May 2027).",
      },
    ],
  },
  {
    heading: "10. Children",
    blocks: [
      {
        kind: "p",
        text: "YCN Labs works with businesses. Our services are not directed at people under 18. If you are under 18, please do not send us an enquiry.",
      },
    ],
  },
  {
    heading: "11. The law and changes to this policy",
    blocks: [
      {
        kind: "p",
        text: "We handle personal information under India's Information Technology Act, 2000 and its rules and, as its provisions come into force, the Digital Personal Data Protection Act, 2023 and its rules. When this policy changes, we publish a new version with a new number and date, and keep a copy of earlier versions.",
      },
    ],
  },
];

export default function PrivacyPage() {
  return (
    <article
      data-testid="legal-document"
      className="pt-24 pb-12 md:py-24 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8"
    >
      <div className="mb-12 space-y-3">
        <h1 className="type-display-page text-[var(--text-primary)]">
          Privacy Policy
        </h1>
        <LegalStatusBadge>
          Version 2 · In force from 28 December 2026
        </LegalStatusBadge>
      </div>

      <div className="space-y-8 type-copy-body text-sm text-[var(--text-secondary)] leading-relaxed">
        {PRIVACY_SECTIONS.map((section) => (
          <section
            key={section.heading}
            className="p-6 sm:p-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-3"
          >
            <h2 className="type-heading-card text-lg font-semibold text-[var(--text-primary)]">
              {section.heading}
            </h2>
            {section.blocks.map((block, index) =>
              block.kind === "p" ? (
                <p key={index}>{block.text}</p>
              ) : (
                <ul key={index} className="list-disc pl-5 space-y-1.5">
                  {block.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )
            )}
          </section>
        ))}
      </div>
    </article>
  );
}
