export interface DirectChannelItem {
  readonly kind: "call" | "whatsapp" | "email";
  readonly label: string;
  readonly value: string;
  readonly href: string;
  readonly external?: boolean;
}

/**
 * Single source of truth for direct contact channels across /contact and /start (#5 F1, #4 B1).
 */
export const DIRECT_CHANNELS: readonly DirectChannelItem[] = [
  {
    kind: "call",
    label: "Call directly",
    value: "+91 83412 26694",
    href: "tel:+918341226694",
  },
  {
    kind: "whatsapp",
    label: "WhatsApp",
    value: "Chat on WhatsApp",
    href: "https://wa.me/918500098868",
    external: true,
  },
  {
    kind: "email",
    label: "Email",
    value: "hello@ycnlabs.com",
    href: "mailto:hello@ycnlabs.com",
  },
] as const;
