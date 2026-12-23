import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";

const baseURL = "http://127.0.0.1:4391";
process.env.TEST_OWNER ||= randomBytes(32).toString("hex");
process.env.TEST_AGENT ||= randomBytes(32).toString("hex");

export default defineConfig({
  testDir: "./tests",
  testMatch: "*.spec.mjs",
  workers: 1,
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4391 --ignore-lock",
    url: baseURL,
    timeout: 90000,
    env: {
      TRACKER_OWNER_KEY: process.env.TEST_OWNER,
      TRACKER_MCP_TOKEN: process.env.TEST_AGENT,
      TRACKER_SUPABASE_URL: "",
      TRACKER_SUPABASE_KEY: "",
      TRACKER_SUPABASE_SECRET: "",
      DEEPSEEK_API_KEY: "",
      TRACKER_SHEETS_URL: "",
      TRACKER_SHEETS_SECRET: "",
      TRACKER_LOCAL_DIR: join(tmpdir(), "tracker-ui-" + process.pid),
    },
  },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
});
