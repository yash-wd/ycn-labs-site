import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service — YCN Labs",
  description:
    "Terms of service for YCN Labs.",
  robots: {
    index: false,
    follow: true,
  },
  alternates: {
    canonical: "https://ycnlabs.com/terms",
  },
};

const TERMS_SECTIONS: ReadonlyArray<{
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
        text: "YCN Labs is the trading name of Yaseen Sayyad, a sole proprietor based in Hyderabad, India. Email: hello@ycnlabs.com.",
      },
    ],
  },
  {
    heading: "2. This website",
    blocks: [
      {
        kind: "p",
        text: "This website explains what we do. Interactive examples and the sample businesses shown in them are fictional demonstrations, not real clients. Nothing on this website is an offer or a contract. We try to keep it accurate, but it may contain errors and may change without notice.",
      },
    ],
  },
  {
    heading: "3. Guides and articles",
    blocks: [
      {
        kind: "p",
        text: "Our guides share general information to help you think through decisions. They are not professional, legal or financial advice for your situation.",
      },
    ],
  },
  {
    heading: "4. Links to other sites",
    blocks: [
      {
        kind: "p",
        text: "Links to other websites, including our social media pages, are for convenience. We are not responsible for the content or practices of sites we do not control.",
      },
    ],
  },
  {
    heading: "5. Projects",
    blocks: [
      {
        kind: "p",
        text: "Every project runs under a separate written agreement. It sets out the scope, price, payment milestones, timeline and support. If the agreement and this page differ, the agreement applies.",
      },
    ],
  },
  {
    heading: "6. Your part",
    blocks: [
      {
        kind: "p",
        text: "You provide the content, brand assets and access to your accounts and services that the project needs, and give feedback within the agreed times. You confirm that you have the right to give us that material. Changes to the agreed scope are quoted before we start them.",
      },
    ],
  },
  {
    heading: "7. Who owns the finished work",
    blocks: [
      {
        kind: "p",
        text: "Unless your agreement says otherwise:",
      },
      {
        kind: "ul",
        items: [
          "- Once you have paid in full, you own the custom code and designs we create for your project.",
          "- Accounts and domains registered for your business stay in your name and under your control.",
          "- We keep ownership of our own reusable tools, components and know-how. Where your project uses them, you receive a licence to use them as part of the delivered work.",
          "- Third-party software, fonts, images and services stay under their own licences.",
        ],
      },
    ],
  },
  {
    heading: "8. Showing your project",
    blocks: [
      {
        kind: "p",
        text: "We show your project in our portfolio only with your written permission.",
      },
    ],
  },
  {
    heading: "9. Fixes after launch",
    blocks: [
      {
        kind: "p",
        text: "For 30 days after launch, we fix, free of charge, defects in our own work that do not match the agreed specification. New features, changes, content updates, and problems caused by third-party services or by changes made by others are quoted separately or covered by an optional maintenance plan.",
      },
    ],
  },
  {
    heading: "10. Liability",
    blocks: [
      {
        kind: "p",
        text: "Unless your agreement says otherwise, and to the extent the law allows:",
      },
      {
        kind: "ul",
        items: [
          "- Our total liability for any claim about a project is limited to the fees you paid us for that project.",
          "- We are not liable for indirect or consequential losses, such as lost profits, revenue, business or data.",
          "- Nothing in these terms limits any liability that the law does not allow to be limited.",
        ],
      },
    ],
  },
  {
    heading: "11. Law, disputes and notices",
    blocks: [
      {
        kind: "p",
        text: "These terms and every project agreement are governed by the laws of India. If a dispute arises, we will first try to settle it by discussion. If that fails, the courts at Hyderabad, Telangana have exclusive jurisdiction, subject to applicable law.",
      },
      {
        kind: "p",
        text: "Legal notices: email hello@ycnlabs.com, or send them to the postal address given in your project agreement.",
      },
    ],
  },
  {
    heading: "12. Changes to these terms",
    blocks: [
      {
        kind: "p",
        text: "When these terms change, we publish a new version with a new number and date. Signed agreements are not changed by updates to this page.",
      },
    ],
  },
];

export default function TermsPage() {
  return (
    <article
      data-testid="legal-document"
      className="pt-24 pb-12 md:py-24 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8"
    >
      <div className="mb-12 space-y-3">
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--text-primary)] font-display">
          Terms of Service
        </h1>
        <p
          role="note"
          data-testid="legal-draft-status"
          className="inline-block px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] font-mono"
        >
          Version 1 · Draft · Not yet in force
        </p>
      </div>

      <div className="space-y-8 text-sm text-[var(--text-secondary)] leading-relaxed">
        {TERMS_SECTIONS.map((section) => (
          <section
            key={section.heading}
            className="p-6 sm:p-8 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-3"
          >
            <h2 className="text-lg font-bold text-[var(--text-primary)] font-display">
              {section.heading}
            </h2>
            {section.blocks.map((block, index) =>
              block.kind === "p" ? (
                <p key={index}>{block.text}</p>
              ) : (
                <ul key={index} className="space-y-1.5 text-xs sm:text-sm">
                  {block.items.map((item) => (
                    <li key={item} className="list-none pl-4 -indent-2.5">
                      {item}
                    </li>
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
