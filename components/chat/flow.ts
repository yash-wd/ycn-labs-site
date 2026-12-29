import { chatCopy as copy, chatControls, copyRevision, copySha256 } from "@/lib/chat/copy";

export type Notice = { noticeVersionId: string; noticeSha256: string };
export type Question = "need" | "name" | "mobile" | "business" | "method" | "email" | "more";
type Method = keyof typeof copy.thanks;
const methods: Method[] = ["whatsapp", "phone", "email"];
export const ordinal = { need: 1, name: 2, mobile: 3, business: 4, method: 5, email: 5, more: 6 };
export const limits: Partial<Record<Question, number>> = {
  need: 1000, name: 100, business: 160, email: 254, more: 1000,
};

export function singleLine(value: string) {
  return value.replace(/\s+/gu, " ");
}
export const hints: Partial<Record<Question, string>> = {
  need: copy.needHelp, mobile: copy.mobileHelp, business: copy.businessHelp, more: copy.moreHelp,
};

type Answers = Partial<Record<Question, string>>;
type Pending = { step: Question; value: string; next: Question | "complete"; body: string };
export type Flow = {
  step: Question | "welcome" | "complete";
  answers: Answers;
  revision: number;
  token?: string;
  pending?: Pending;
  uncertain?: boolean;
  error?: string;
  end?: string;
};
export const fresh = (): Flow => ({ step: "welcome", answers: {}, revision: 0 });
export function closeLabel(flow: Flow, sending: boolean) {
  if (flow.token) return copy.closeAfter;
  return sending || flow.uncertain ? chatControls.uncertain : copy.closeBefore;
}

export function mobileDigits(value: string) {
  const compact = value.replace(/[ -]/g, "").replace(/^(?:\+91|0)/, "");
  return /^[6-9][0-9]{9}$/.test(compact) ? compact : "";
}

export function prepare(flow: Flow, raw: string, skip: boolean, notice: Notice): Flow {
  if (flow.pending) return { ...flow, error: undefined }; // Retry the exact bytes.
  const { answers, step } = flow;
  if (step === "welcome" || step === "complete") return flow;
  const value = singleLine(raw).trim().normalize("NFC");
  const invalid = (error: string) => ({ ...flow, error });
  if (skip && step !== "more") return invalid(copy.errors.empty);
  if (!skip && (!/[^\p{Z}\p{Cf}\p{M}]/u.test(value) || /[\p{Cc}\p{Cs}]/u.test(value))) {
    return invalid(copy.errors.empty);
  }
  const length = Array.from(value).length;
  if (step === "need" || step === "name") {
    if (step === "need" ? length > 1000 : length < 2 || length > 100) return invalid(copy.errors.empty);
    return { step: step === "need" ? "name" : "mobile", answers: { ...answers, [step]: value }, revision: 0 };
  }
  const queue = (next: Pending["next"], fields: object): Flow => {
    const messageId = crypto.randomUUID();
    const body = JSON.stringify(step === "mobile"
      ? { messageId, need: answers.need, name: answers.name, ...fields, ...notice,
          copyRevision, copySha256, startConfirmed: true, contactAgreement: true }
      : { messageId, step, expectedRevision: flow.revision, ...fields });
    return { ...flow, error: undefined, pending: { step, value: skip ? copy.skip : value, next, body } };
  };
  switch (step) {
    case "mobile": {
      const mobile = mobileDigits(value);
      return mobile ? queue("business", { mobile }) : invalid(copy.errors.mobile);
    }
    case "business":
      return length > 160 ? invalid(copy.errors.empty) : queue("method", { business: value });
    case "method": {
      const method = methods[copy.methods.findIndex(label => label === value)];
      return method ? queue(method === "email" ? "email" : "more", { method }) : invalid(copy.errors.empty);
    }
    case "email":
      return length <= 254 && /^(?!\.)(?!.*\.\.)[A-Za-z0-9_'+.-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/.test(value)
        ? queue("more", { email: value.toLowerCase(), emailAgreement: true }) : invalid(copy.errors.email);
    case "more":
      return length > 1000 && !skip ? invalid(copy.errors.empty)
        : queue("complete", skip ? { skip: true } : { note: value });
  }
}

export function settle(flow: Flow, status: number, data: unknown): Flow {
  const p = flow.pending;
  if (!p) return flow;
  const created = p.step === "mobile";
  const answers = { ...flow.answers, [p.step]: p.value };
  const finish = (message: string): Flow => ({
    ...fresh(), step: "complete", answers: message === copy.errors.later ? flow.answers : answers,
    end: message.replace("<name>", () => answers.name ?? ""),
  });
  const retry = (uncertain = false) => ({ ...flow, uncertain: flow.uncertain || uncertain,
    error: status === 429 ? copy.errors.limited : copy.errors.notSent });
  if (status === 429 || status === 503 || status === 408) return retry();
  if (status >= 400 && status < 500) {
    return created ? { ...flow, pending: undefined, error: copy.errors.notSent } : finish(copy.errors.later);
  }
  if (status !== 200 && status !== 201) return retry(true);
  if (!data || typeof data !== "object" || !("accepted" in data) || data.accepted !== true) return retry(true);
  if (created && status === 200 && !("updateToken" in data)) return finish(copy.errors.acceptedWithoutToken);
  const revision = created ? 0 : flow.revision + 1;
  if (!("revision" in data) || data.revision !== revision || !("next" in data) || data.next !== p.next) {
    return retry(true);
  }
  if (created) {
    if (status !== 201 || !("updateToken" in data) || typeof data.updateToken !== "string" ||
        !/^[0-9a-f]{64}$/.test(data.updateToken)) return retry(true);
    return { step: p.next, answers, token: data.updateToken, revision };
  }
  if (status !== 200) return retry(true);
  if (p.next === "complete") {
    const method = methods[copy.methods.findIndex(label => label === answers.method)];
    return finish(copy.thanks[method]);
  }
  return { step: p.next, answers, token: flow.token, revision };
}

export async function submit(flow: Flow, signal: AbortSignal) {
  if (!flow.pending) return flow;
  try {
    const result = await fetch(flow.token ? "/api/chat/update" : "/api/chat/create", {
      method: "POST", signal, body: flow.pending.body, cache: "no-store", credentials: "omit",
      // WebKit sends a null Origin on these POSTs with no-referrer.
      // Keep the origin check intact without forwarding the page path or query.
      redirect: "error", referrerPolicy: "strict-origin", mode: "same-origin",
      headers: { "Content-Type": "application/json", ...(flow.token ? { "X-Chat-Update": flow.token } : {}) },
    });
    return settle(flow, result.status, result.ok ? await result.json() : null);
  } catch {
    return settle(flow, 0, null);
  }
}
