import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { isRemoteAgent, privacy, store } from "../tracker/access.js";
import { registerTools } from "../tracker/tools.mjs";
import { duplicate } from "../tracker/schema.mjs";
import { act } from "../radar/server.js";
import { failure } from "../radar/service.mjs";
import { registerRadarTools } from "../radar/tools.mjs";

export const prerender = false;
const reply = (message, status, headers) => Response.json(
  { jsonrpc: "2.0", id: null, error: { code: -32000, message } },
  { status, headers: { ...privacy, ...headers } },
);
const result = (data, isError = false) => ({ isError, content: [{ type: "text", text: JSON.stringify(data) }] });

async function call(method, data, select) {
  try {
    const db = await store();
    if (method === "GET") {
      const rows = (await db.list()).toSorted((a,b) => a.deadline.localeCompare(b.deadline));
      return result(select(rows));
    }
    if (method === "POST") {
      const same = duplicate(data, await db.list());
      if (same) return result({ error: "Lomba ini sudah ada. Gunakan update_competition.", id: same.id }, true);
    }
    const row = method === "POST" ? await db.save(data, "mcp") : await db.change(data, "mcp");
    return row ? result(row) : result({ error: "Data berubah. Muat ulang dan periksa versi terbaru." }, true);
  } catch (err) {
    if (err.name === "ZodError") return result({ error: "Periksa isian " + err.issues[0].path.join(".") + "." }, true);
    return result({ error: "Penyimpanan tidak tersedia. Coba lagi nanti." }, true);
  }
}
async function radar(action, data) {
  try { return result(await act(action, data, "mcp")); } catch (err) { return result(failure(err).body, true); }
}

// Stateless: every request gets its own server, so any Vercel instance can answer it.
export async function ALL({ request }) {
  if (!isRemoteAgent(request)) return reply("Token tidak valid.", 401, { "WWW-Authenticate": "Bearer" });
  if (request.method !== "POST") return reply("Gunakan POST.", 405, { Allow: "POST" });
  const raw = await request.text();
  if (raw.length > 65_536) return reply("Data terlalu besar.", 413);
  let parsedBody;
  try { parsedBody = JSON.parse(raw); } catch { return reply("Format JSON tidak valid.", 400); }

  const server = new McpServer({ name: "tracker-lomba", version: "1.1.0" });
  registerTools(server, call);
  registerRadarTools(server, radar);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(request, { parsedBody });
  for (const [name, value] of Object.entries(privacy)) response.headers.set(name, value);
  return response;
}
