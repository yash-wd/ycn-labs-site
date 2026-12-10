import Link from "next/link";

interface ShortFormPrivacyNoticeProps {
  id?: string;
  testId?: string;
}

/**
 * Approved short enquiry notice shared verbatim by /contact and /start (#5 M1, #4 B3).
 */
export function ShortFormPrivacyNotice({
  id = "enquiry-privacy-notice",
  testId = "contact-form-notice",
}: ShortFormPrivacyNoticeProps) {
  return (
    <p
      id={id}
      data-testid={testId}
      className="text-xs text-[var(--text-secondary)] leading-relaxed"
    >
      We use these details to reply to your enquiry and, if you ask, to prepare a quote. Our{" "}
      <Link
        href="/privacy"
        className="underline text-[var(--link-text)] hover:text-[var(--action-blue)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-xs"
      >
        Privacy Policy
      </Link>{" "}
      explains who helps us process them, how long we keep them and your rights. Please don&apos;t include passwords, payment details or other sensitive information.
    </p>
  );
}
