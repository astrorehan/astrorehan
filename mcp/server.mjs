import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "../src/tracker/tools.mjs";

const origin = new URL(process.env.TRACKER_ORIGIN ?? "http://127.0.0.1:4321");
const key = process.env.TRACKER_MCP_TOKEN;
if (!key || key.length < 32) throw new Error("Set TRACKER_MCP_TOKEN");
if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))) {
  throw new Error("Use HTTPS for a remote tracker");
}
const server = new McpServer({ name: "tracker-lomba", version: "1.0.0" });

async function call(method, body, select = x => x) {
  const res = await fetch(new URL("/api/competitions", origin), {
    method, redirect: "error", signal: AbortSignal.timeout(30000),
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return {
    isError: !res.ok,
    content: [{ type: "text", text: JSON.stringify(res.ok ? select(data) : data) }],
  };
}

registerTools(server, call);

await server.connect(new StdioServerTransport());
