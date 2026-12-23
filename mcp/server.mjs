import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "../src/tracker/tools.mjs";
import { registerRadarTools } from "../src/radar/tools.mjs";

const origin = new URL(process.env.TRACKER_ORIGIN ?? "http://127.0.0.1:4321");
const key = process.env.TRACKER_MCP_TOKEN;
if (!key || key.length < 32) throw new Error("Set TRACKER_MCP_TOKEN");
if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))) {
  throw new Error("Use HTTPS for a remote tracker");
}
const server = new McpServer({ name: "tracker-lomba", version: "1.1.0" });

async function request(path, method, body, select = x => x, timeout = 30000) {
  const res = await fetch(new URL(path, origin), {
    method, redirect: "error", signal: AbortSignal.timeout(timeout),
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return {
    isError: !res.ok,
    content: [{ type: "text", text: JSON.stringify(res.ok ? select(data) : data) }],
  };
}

registerTools(server, (method, body, select) => request("/api/competitions", method, body, select));
// Reading a page and its summary can take longer than a tracker write.
registerRadarTools(server, (action, data) => request("/api/radar", "POST", { action, ...data }, undefined, 100000));

await server.connect(new StdioServerTransport());
