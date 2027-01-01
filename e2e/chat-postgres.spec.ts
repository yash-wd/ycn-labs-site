import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { chatCopy as c } from "../lib/chat/copy";
import { namespace, testNotice, noticeHash } from "../lib/chat/contract";

if (process.env.CHAT_BROWSER_DB === "1") {
  test("guided chat @realdb saves a complete enquiry through the real routes", async ({ page, baseURL }) => {
    const url = process.env.DATABASE_URL ?? "";
    const match = /^postgres:\/\/postgres@127\.0\.0\.1:\d+\/(chat_test_[a-f0-9]{32})$/.exec(url);
    if (!match || process.env.NEXT_PUBLIC_SITE_ENV !== "test" || process.env.CHAT_ENABLED !== "1" ||
        !baseURL || baseURL !== process.env.CHAT_ORIGIN || !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL) ||
        ["RESEND_API_KEY", "LEAD_DESTINATION_EMAIL", "UPSTASH_REDIS_REST_URL",
          "UPSTASH_REDIS_REST_TOKEN", "SENTRY_DSN", "NETLIFY", "VERCEL"].some(k => process.env[k])) {
      throw new Error("Isolated local database required");
    }
    const db = match[1];
    const options = { max: 1, prepare: false, onnotice: () => {} };
    const admin = postgres(url.replace(db, "ycn_chat_a_test"), options);
    const sql = postgres(url, options);
    let created = false;
    try {
      expect((await admin`SELECT current_database() AS db`)[0].db).toBe("ycn_chat_a_test");
      await admin`CREATE DATABASE ${admin(db)}`;
      created = true;
      expect((await sql`SELECT current_database() AS db`)[0].db).toBe(db);
      await sql.unsafe(await readFile("lib/db/migrations/STAGING_BOOTSTRAP_ALL.sql", "utf8"));
      await sql`INSERT INTO privacy_notice_versions
        (notice_version_id, notice_type, status, default_enquiry_basis_code, covers_enquiry_processing,
         content_snapshot, content_sha256, published_at, effective_at, owner_approved_by, owner_approved_at)
        VALUES (${testNotice.id},'enquiry','published_immutable','consent',true,
          ${testNotice.body},${noticeHash},now(),now(),'Synthetic fixture only',now())`;

      await page.setExtraHTTPHeaders({ "x-nf-client-connection-ip": "192.0.2.40" });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 1440, height: 900 });
      const responses: number[] = [];
      page.on("response", r => {
        if (r.url().startsWith(baseURL + "/api/chat/")) responses.push(r.status());
      });
      await page.goto("/");
      await page.locator("[data-chat-launch]").click({ timeout: 15000 });
      const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
      const answer = async (name: string, value: string) => {
        const field = page.getByRole("textbox", { name, exact: true });
        await field.fill(value);
        await field.press("Enter");
      };
      await click(c.start);
      await click(c.choices[0]);
      await answer(c.name, "Demo");
      expect(responses).toEqual([]);
      await answer(c.mobile, "9876543210");
      const shop = "Synthetic " + randomUUID();
      await answer(c.business, shop);
      await click(c.methods[2]);
      await answer(c.email, "demo@example.invalid");
      await click(c.skip);
      await expect(page.locator(".chat-history")).toContainText(c.thanks.email.replace("<name>", "Demo"));
      expect(responses).toEqual([201, 200, 200, 200, 200]);
      const rows = await sql`SELECT chat_step, notification_status, chat_completion_status,
        chat_revision, chat_notice_id, chat_namespace, business_type FROM leads`;
      expect([...rows]).toEqual([{ chat_step: "complete", notification_status: "skipped",
        chat_completion_status: "skipped", chat_revision: 4, chat_notice_id: testNotice.id,
        chat_namespace: namespace, business_type: shop }]);
      expect(await sql`SELECT 1 FROM lead_submission_receipts`).toHaveLength(5);
      expect(await sql`SELECT 1 FROM lead_consent_events WHERE event_action='granted'`).toHaveLength(3);
    } finally {
      await sql.end();
      try {
        if (created) await admin`DROP DATABASE ${admin(db)} WITH (FORCE)`;
      } finally {
        await admin.end();
      }
    }
  });
}
