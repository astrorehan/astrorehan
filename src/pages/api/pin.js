import { isOwner, privacy, sameOrigin, savePin } from "../../tracker/access.js";
import { pinProblem } from "../../tracker/pin.mjs";

export const prerender = false;
const reply = (body, status = 200) => Response.json(body, { status, headers: privacy });
const error = (message, status) => reply({ error: message }, status);

// Only the signed-in owner can set or remove the PIN. Agents cannot.
export async function ALL({ request, cookies }) {
  try {
    if (!await isOwner(cookies)) return error("Silakan masuk kembali.", 401);
    if (!["POST", "DELETE"].includes(request.method)) return error("Metode tidak didukung.", 405);
    if (!sameOrigin(request)) return error("Asal permintaan ditolak.", 403);
    if (request.method === "DELETE") {
      await savePin(null);
      return reply({ ok: true });
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) return error("Gunakan JSON.", 415);
    const { pin } = JSON.parse((await request.text()).slice(0, 200));
    const problem = pinProblem(pin);
    if (problem) return error(problem, 400);
    await savePin(pin);
    return reply({ ok: true });
  } catch (err) {
    if (err instanceof SyntaxError) return error("Format JSON tidak valid.", 400);
    return error("PIN belum bisa disimpan. Coba lagi nanti.", 503);
  }
}
