import { expect, it, vi } from "vitest";
import { chatCopy as c, chatControls, copySha256 } from "../lib/chat/copy";
import { createSchema, noticeHash, testNotice, updateSchema } from "../lib/chat/contract";
import { closeLabel, fresh, mobileDigits, prepare, settle, submit, type Flow } from "../components/chat/flow";

const notice = { noticeVersionId: testNotice.id, noticeSha256: noticeHash };
const token = "a".repeat(64);
function answer(flow: Flow, value: string) {
  return prepare(flow, value, false, notice);
}
function q3() {
  const need = answer({ ...fresh(), step: "need" }, " A\r\nwebsite ");
  expect(need.pending).toBeUndefined();
  const name = answer(need, "Demo");
  expect(name.pending).toBeUndefined();
  return answer(name, "+91 98765-43210");
}
function create() {
  return settle(q3(), 201, { accepted: true, updateToken: token, revision: 0, next: "business" });
}
function save(flow: Flow, next: string) {
  expect(updateSchema.safeParse(JSON.parse(flow.pending!.body)).success).toBe(true);
  return settle(flow, 200, { accepted: true, revision: flow.revision + 1, next });
}

it("keeps Q1 and Q2 local, then submits only the canonical Q3 evidence", () => {
  const queued = q3();
  const body = createSchema.parse(JSON.parse(queued.pending!.body));
  expect(body).toMatchObject({ need: "A website", name: "Demo", mobile: "9876543210",
    contactAgreement: true, startConfirmed: true, copySha256, ...notice });
  expect(closeLabel(queued, false)).toBe(c.closeBefore);
  expect(closeLabel(queued, true)).toBe(chatControls.uncertain);
  expect(closeLabel(create(), false)).toBe(c.closeAfter);
});

it("normalizes only supported mobile formats without truncation", () => {
  for (const value of ["98765 43210", "0-98765-43210", "+91 9876543210"]) {
    expect(mobileDigits(value)).toBe("9876543210");
  }
  for (const value of ["+91 09876543210", "919876543210", "1234567890", "987654321०", "9876543210x"]) {
    expect(mobileDigits(value)).toBe("");
  }
});

it("retains request identity through ambiguous and throttled responses", () => {
  let flow = q3();
  const original = flow.pending!.body;
  for (const status of [0, 429, 503, 502, 200, 201]) {
    flow = settle(flow, status, {});
    expect(flow.step).toBe("mobile");
    expect(closeLabel(flow, false)).toBe(chatControls.uncertain);
    flow = answer(flow, "changed");
    expect(flow.pending!.body).toBe(original);
  }
  const stop = settle(flow, 200, { accepted: true });
  expect(stop.end).toBe(c.errors.acceptedWithoutToken.replace("<name>", "Demo"));
  expect(stop.pending).toBeUndefined();
  expect(stop.token).toBeUndefined();
});

it.each(c.methods)("follows the server's write-once order for %s", label => {
  const business = answer(create(), "Shop");
  const preference = answer(save(business, "method"), label);
  const email = label === c.methods[2];
  const choice = save(preference, email ? "email" : "more");
  if (email) {
    expect(answer(choice, "bad").error).toBe(c.errors.email);
    expect(JSON.parse(answer(choice, "demo@example.invalid").pending!.body).emailAgreement).toBe(true);
  }
  const more = email ? save(answer(choice, "demo@example.invalid"), "more") : choice;
  const last = prepare(more, email ? "Hello" : "", !email, notice);
  const complete = save(last, "complete");
  const method = email ? "email" : label === c.methods[1] ? "phone" : "whatsapp";
  expect(complete.end).toBe(c.thanks[method].replace("<name>", "Demo"));
  expect(complete.token).toBeUndefined();
  expect(complete.pending).toBeUndefined();
});

it("never advances on a malformed acknowledgement, and ends on refused edits", () => {
  const business = answer(create(), "Synthetic");
  expect(settle(business, 200, { accepted: true, revision: 1, next: "more" }).step).toBe("business");
  for (const status of [401, 403, 409]) {
    const refused = settle(business, status, {});
    expect(refused.end).toBe(c.errors.later);
    expect(refused.token).toBeUndefined();
    expect(refused.answers.business).toBeUndefined();
  }
});

it("uses only the update header for the volatile token and omits cookies", async () => {
  const mock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  try {
    const flow = answer(create(), "Shop");
    const retry = await submit(flow, new AbortController().signal);
    expect(retry.pending).toEqual(flow.pending);
    expect(mock).toHaveBeenCalledWith("/api/chat/update", expect.objectContaining({
      credentials: "omit", mode: "same-origin", referrerPolicy: "strict-origin", redirect: "error",
      headers: { "X-Chat-Update": token, "Content-Type": "application/json" },
    }));
    expect(flow.pending!.body).not.toContain(token);
  } finally {
    mock.mockRestore();
  }
});
