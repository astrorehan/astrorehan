import { isCron, privacy } from "../../tracker/access.js";
import { act } from "../../radar/server.js";
import { failure } from "../../radar/service.mjs";

export const prerender = false;
const reply = (body, status = 200) => Response.json(body, { status, headers: privacy });

// Vercel Cron sends CRON_SECRET as a Bearer token.
export async function GET({ request }) {
  if (!isCron(request)) return reply({ error: "Token tidak valid." }, 401);
  try {
    const { started, message, result } = await act("scan", {}, "cron");
    return reply({ started, message, result });
  } catch (err) {
    console.error("radar cron", err.name, err.message);
    const { status, body } = failure(err);
    return reply(body, status);
  }
}
