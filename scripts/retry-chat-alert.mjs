// Owner terminal with production credentials only. Copy state and exact stamp
// from --list-chats after inspecting the provider and mailbox for this event.
// node scripts/retry-chat-alert.mjs creation|completion <reference> failed|unknown "<stamp>" --confirmed-not-delivered
import { registerHooks } from "node:module";
import postgres from "postgres";

// Node 24 strips TS types but does not infer .ts for Next's relative imports.
// Limit resolution to the site's own library, leaving packages untouched.
const library = new URL("../lib/", import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(library) && /^\.\.?\/[\w/-]+$/.test(specifier) &&
        new URL(specifier, context.parentURL).href.startsWith(library)) {
      return next(specifier + ".ts", context);
    }
    return next(specifier, context);
  },
});

try {
  const { settings } = await import("../lib/chat/gate.ts");
  const { inspectedAttempt, retryAlert } = await import("../lib/chat/retry.ts");
  const args = process.argv.slice(2);
  inspectedAttempt(args);
  const cfg = settings();
  if (cfg.mode !== "production") throw new Error("Production only");
  const sql = postgres(cfg.url, { max: 1, prepare: false, connect_timeout: 3,
    connection: { statement_timeout: 5000, lock_timeout: 3000 }, onnotice: () => {} });
  try {
    const outcome = await retryAlert(sql, cfg, args);
    process.stdout.write((outcome ?? "not claimed") + "\n");
    if (outcome !== "sent") process.exitCode = 1;
  } finally {
    await sql.end();
  }
} catch {
  console.error("Retry unconfirmed. Inspect state and delivery before any further attempt.");
  process.exitCode = 1;
}
