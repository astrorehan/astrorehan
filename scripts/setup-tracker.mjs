import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";

const path = ".env.local";
const config = existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
const missing = ["TRACKER_OWNER_KEY", "TRACKER_MCP_TOKEN"].filter(k => !(k in config));
if (missing.length) {
  const values = missing.map(k => k + "=" + randomBytes(32).toString("hex"));
  appendFileSync(path, "\n" + values.join("\n") + "\n", { mode: 0o600 });
}
if (!existsSync(".env.mcp")) {
  const { TRACKER_MCP_TOKEN } = parseEnv(readFileSync(path, "utf8"));
  appendFileSync(".env.mcp", "TRACKER_MCP_TOKEN=" + TRACKER_MCP_TOKEN + "\nTRACKER_ORIGIN=http://127.0.0.1:4321\n", { mode: 0o600 });
}
console.log("Kunci lokal ada di .env.local. Gunakan TRACKER_OWNER_KEY untuk masuk ke /tracker.");
