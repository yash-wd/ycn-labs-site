import { createHash } from "node:crypto";
import { z } from "zod";
import { copyRevision, copySha256 } from "./copy";

// A synthetic fixture, never a public policy or a notice for the existing forms.
export const testNotice = {
  id: "test-only-guided-chat-v1",
  body: "Synthetic local test fixture for guided chat. No public collection.",
};
export const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
export const noticeHash = sha(testNotice.body);
export const namespace = "test:chat:v1";

export class ChatError extends Error {
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
  readonly status: number;
}

function clean(max: number, min = 1) {
  return z.string().refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
    .transform(value => value.trim().normalize("NFC"))
    .refine(value => {
      const length = Array.from(value).length;
      return length >= min && length <= max && /[^\p{Z}\p{Cf}\p{M}]/u.test(value);
    });
}

const messageId = z.uuidv4().transform(value => value.toLowerCase());
const honeypot = z.string().max(256).optional().default("");
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const createSchema = z.strictObject({
  messageId, honeypot, need: clean(1000), name: clean(100, 2),
  mobile: z.string().regex(/^[6-9][0-9]{9}$/),
  noticeVersionId: z.string().min(1).max(100), noticeSha256: digest,
  copyRevision: z.string().min(1).max(80), copySha256: digest,
  startConfirmed: z.literal(true), contactAgreement: z.literal(true),
});
const common = { messageId, honeypot, expectedRevision: z.number().int().min(0).max(3) };
export const updateSchema = z.union([
  z.strictObject({ ...common, step: z.literal("business"), business: clean(160) }),
  z.strictObject({ ...common, step: z.literal("method"), method: z.enum(["whatsapp", "phone", "email"]) }),
  z.strictObject({ ...common, step: z.literal("email"), email: clean(254).pipe(z.email()).transform(value => value.toLowerCase()),
    emailAgreement: z.literal(true) }),
  z.strictObject({ ...common, step: z.literal("more"), note: clean(1000) }),
  z.strictObject({ ...common, step: z.literal("more"), skip: z.literal(true) }),
]);

export type Create = z.infer<typeof createSchema>;
export type Update = z.infer<typeof updateSchema>;

export function assertCurrentScript(input: Create, notice: { id: string; hash: string }) {
  if (input.noticeVersionId !== notice.id || input.noticeSha256 !== notice.hash ||
      input.copyRevision !== copyRevision || input.copySha256 !== copySha256) {
    throw new ChatError(409, "NOTICE_CHANGED");
  }
}

export function nextStep(input: Update) {
  switch (input.step) {
    case "business": return "method";
    case "method": return input.method === "email" ? "email" : "more";
    case "email": return "more";
    case "more": return "complete";
  }
}
