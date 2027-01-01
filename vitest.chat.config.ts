import { defineConfig } from "vitest/config";

export default defineConfig({
  envDir: false,
  test: {
    include: ["scripts/guided-chat.pg.ts", "scripts/chat-production.pg.ts", "scripts/chat-mail-deadline.pg.ts"],
    environment: "node",
    passWithNoTests: false,
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
