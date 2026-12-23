import { waitUntil } from "@vercel/functions";
import { getSecret } from "astro:env/server";
import { configured, store as trackerStore, useDatabase } from "../tracker/access.js";
import { deepseek, defaultModel } from "./deepseek.mjs";
import { fileBackend, radarStore, supabaseBackend } from "./store.mjs";
import { createRadar } from "./service.mjs";

// Radar uses the tracker database. Development without a database uses a local file.
async function connect() {
  if (!configured()) throw new Error("Radar belum dikonfigurasi.");
  const call = useDatabase();
  if (call) return radarStore(supabaseBackend(call));
  if (import.meta.env.DEV) return radarStore(await fileBackend(getSecret("TRACKER_LOCAL_DIR")));
  throw new Error("Radar memerlukan Supabase.");
}

const tracker = {
  async rows(fresh) {
    const db = await trackerStore();
    return !fresh && db.snapshot()?.rows || db.list();
  },
  save: async (data, source) => (await trackerStore()).save(data, source),
};
function ai() {
  const key = getSecret("DEEPSEEK_API_KEY")?.trim();
  return key ? deepseek(key, { model: getSecret("DEEPSEEK_MODEL")?.trim() || defaultModel }) : null;
}

let radar;
export function act(action, data, by) {
  radar ??= connect().then(store => createRadar({
    store, tracker, ai, background: work => import.meta.env.DEV ? work : waitUntil(work),
  })).catch(error => { radar = undefined; throw error; });
  return radar.then(run => run(action, data, by));
}
