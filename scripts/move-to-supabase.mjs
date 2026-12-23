import { cells, createStore } from "../src/tracker/store.mjs";
import { sheetsStore } from "../src/tracker/sheets.mjs";
import { supabase, supabaseStore } from "../src/tracker/supabase.mjs";

// Copy rows that Supabase does not have. This script never changes the Sheet or an existing Supabase row.
const env = process.env;
const source = createStore(sheetsStore(env.TRACKER_SHEETS_URL, env.TRACKER_SHEETS_SECRET));
const target = createStore(supabaseStore(supabase(env.TRACKER_SUPABASE_URL, env.TRACKER_SUPABASE_KEY, env.TRACKER_SUPABASE_SECRET)));
const copy = !process.argv.includes("--check");

const rows = await source.list();
const present = new Set((await target.list()).map(row => row.id));
let added = 0;
if (copy) for (const row of rows) {
  if (present.has(row.id)) continue;
  if (!await target.write(null, cells(row))) throw new Error("Data berubah. Jalankan lagi.");
  added++;
}
const saved = new Map((await target.list()).map(row => [row.id, row]));
const missing = rows.filter(row => !saved.has(row.id));
const different = rows.filter(row => saved.has(row.id) && saved.get(row.id).version !== row.version);
console.log(`Sheets ${rows.length} baris. Supabase ${saved.size} baris. Disalin ${added}. Belum ada ${missing.length}. Berbeda ${different.length}.`);
for (const row of different) {
  const other = saved.get(row.id);
  const names = Object.keys(row).filter(key => key !== "version" && row[key] !== other[key]);
  console.log(`- ${row.id}: ${names.join(", ")}. Versi ${row.updatedAt > other.updatedAt ? "Sheets" : "Supabase"} lebih baru.`);
}
if (missing.length) process.exitCode = 1;
