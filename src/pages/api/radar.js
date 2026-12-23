import { isAgent, isOwner, privacy, sameOrigin } from "../../tracker/access.js";
import { act } from "../../radar/server.js";
import { failure } from "../../radar/service.mjs";

export const prerender = false;
const reply = (body, status = 200) => Response.json(body, { status, headers: privacy });
const error = (message, status) => reply({ error: message }, status);

// GET lists candidates. POST runs one action: {"action":"get","id":"…"}.
export async function ALL({ request, cookies, url }) {
  try {
    const agent = isAgent(request);
    if (!agent && !await isOwner(cookies)) return error("Silakan masuk kembali.", 401);
    if (request.method === "GET") return reply(await act("search", { view: url.searchParams.get("view") ?? "all", limit: 100, offset: Number(url.searchParams.get("offset")) || 0 }));
    if (request.method !== "POST") return error("Metode tidak didukung.", 405);
    if (!agent && !sameOrigin(request)) return error("Asal permintaan ditolak.", 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Gunakan JSON.", 415);
    const raw = await request.text();
    if (raw.length > 3_100_000) return error("Data terlalu besar.", 413);
    const { action, ...data } = JSON.parse(raw);
    // Only a draft can carry a screenshot.
    if (action !== "draft" && raw.length > 65_536) return error("Data terlalu besar.", 413);
    return reply(await act(action, data, agent ? "mcp" : "owner"));
  } catch (err) {
    if (err instanceof SyntaxError) return error("Format JSON tidak valid.", 400);
    const { status, body } = failure(err);
    if (status === 503) console.error("radar", err.name, err.message);
    return reply(body, status);
  }
}
