import { isOwner, isAgent, sameOrigin, privacy, store } from "../../tracker/access.js";
import { create, update, identity, duplicate } from "../../tracker/schema.mjs";

export const prerender = false;
const reply = (body, status = 200) => Response.json(body, { status, headers: privacy });
const error = (message, status) => reply({ error: message }, status);

export async function ALL({ request, cookies }) {
  try {
    const { method } = request;
    const agent = isAgent(request);
    if (!agent && !await isOwner(cookies)) return error("Silakan masuk kembali.", 401);
    if (!agent && method !== "GET" && !sameOrigin(request)) return error("Asal permintaan ditolak.", 403);
    if (agent && method === "DELETE") return error("Hanya pemilik yang bisa menghapus lomba.", 403);
    const db = await store();
    if (method === "GET") {
      const rows = (await db.list()).toSorted((a,b) => a.deadline.localeCompare(b.deadline));
      return Response.json(rows, { headers: { ...privacy, "X-Tracker-Store": db.kind } });
    }
    const schema = { POST: create, PATCH: update, DELETE: identity }[method];
    if (!schema) return error("Metode tidak didukung.", 405);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Gunakan JSON.", 415);
    const raw = await request.text();
    if (raw.length > 65_536) return error("Data terlalu besar.", 413);
    const data = schema.parse(JSON.parse(raw));
    const source = agent ? "mcp" : "owner";
    if (method === "POST") {
      const same = agent && duplicate(data, await db.list());
      if (same) return reply({ error: "Lomba ini sudah ada. Gunakan update_competition.", id: same.id }, 409);
      return reply(await db.save(data, source), 201);
    }
    const result = method === "PATCH" ? await db.change(data, source) : await db.remove(data);
    if (!result) return error("Data berubah. Muat ulang dan periksa versi terbaru.", 409);
    return reply(method === "PATCH" ? result : { ok: true });
  } catch (err) {
    if (err.name === "ZodError") return error("Periksa isian " + err.issues[0].path.join(".") + ".", 400);
    if (err instanceof SyntaxError) return error("Format JSON tidak valid.", 400);
    return error("Penyimpanan tidak tersedia. Coba lagi nanti.", 503);
  }
}
