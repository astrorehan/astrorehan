import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { digest } from "./model.mjs";

export const empty = () => ({ format: 1, candidates: [], sources: {}, ended: {}, run: null, history: [] });

function check(state) {
  // Stop instead of replacing data from a newer or damaged file.
  if (state?.format !== 1 || !Array.isArray(state.candidates)) throw new Error("Format data Radar tidak dikenal.");
  return state;
}
const parse = text => check(JSON.parse(text));

// Supabase stores each candidate as one row. The revision stops two instances from overwriting each other.
export function supabaseBackend(call) {
  return {
    async read() {
      const found = await call("radar_read");
      return found?.revision ? { state: check(found.state), tag: found.revision } : { state: null, tag: null };
    },
    write: (state, tag) => call("radar_write", { p_revision: tag ?? 0, p_state: state }),
  };
}

export async function fileBackend(directory = join(homedir(), ".astrorehan")) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "radar.json");
  const read = async () => {
    try {
      const text = await readFile(file, "utf8");
      return { state: parse(text), tag: digest(text) };
    } catch (error) {
      if (error.code === "ENOENT") return { state: null, tag: null };
      throw error;
    }
  };
  // One development server writes this file, so a queue is enough.
  let queue = Promise.resolve();
  return {
    read,
    write: (state, tag) => queue = queue.catch(() => {}).then(async () => {
      if ((await read()).tag !== tag) return null;
      const text = JSON.stringify(state);
      const temp = file + "." + randomUUID() + ".tmp";
      try { await writeFile(temp, text, { mode: 0o600 }); await rename(temp, file); } finally { await rm(temp, { force: true }); }
      return digest(text);
    }),
  };
}

export function memoryBackend(initial = null) {
  let text = initial && JSON.stringify(initial);
  return {
    read: async () => text ? { state: parse(text), tag: digest(text) } : { state: null, tag: null },
    write: async (state, tag) => {
      if ((text ? digest(text) : null) !== tag) return null;
      text = JSON.stringify(state);
      return digest(text);
    },
  };
}

// Short memory cache. It keeps the number of storage calls low.
export function radarStore(backend, { ttl = 15_000, clock = Date.now } = {}) {
  let cached;
  let pending;
  async function load() {
    const { state, tag } = await backend.read();
    cached = { state: state ?? empty(), tag, at: clock() };
    return cached;
  }
  async function read(fresh = false) {
    if (!fresh && cached && clock() - cached.at < ttl) return cached.state;
    pending ??= load().finally(() => { pending = undefined; });
    return (await pending).state;
  }
  // `work` changes a copy. It runs again on newer data when another writer was first.
  async function mutate(work) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { state, tag } = await load();
      const draft = structuredClone(state);
      const result = await work(draft);
      if (result === false) return false;
      const saved = await backend.write(draft, tag);
      if (saved) {
        cached = { state: draft, tag: saved, at: clock() };
        return result ?? true;
      }
      await new Promise(resolve => setTimeout(resolve, 40 + Math.random() * 160));
    }
    throw new Error("Data Radar sedang dipakai proses lain.");
  }
  return { read, mutate };
}
