import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { workbookStore } from "../src/tracker/local.mjs";
import { createStore, cells } from "../src/tracker/store.mjs";
import { sheetsStore } from "../src/tracker/sheets.mjs";
import { supabase, supabaseStore } from "../src/tracker/supabase.mjs";
import { competition, defaults } from "../src/tracker/schema.mjs";
import { statuses } from "../src/tracker/fields.mjs";

const [, , path, target] = process.argv;
const { env } = process;
const targets = {
  "--supabase": () => supabaseStore(supabase(env.TRACKER_SUPABASE_URL, env.TRACKER_SUPABASE_KEY, env.TRACKER_SUPABASE_SECRET)),
  "--sheets": () => sheetsStore(env.TRACKER_SHEETS_URL, env.TRACKER_SHEETS_SECRET),
};
if (!path || (target && !targets[target])) throw new Error("npm run tracker:import -- <file.csv> [--supabase | --sheets]");
const months = "Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des".toLowerCase().split(" ");
const statusCodes = new Map(Object.entries(statuses).map(([k,v]) => [v,k]));
statusCodes.set("Belum ikut (masih opsi)", "option");

function iso(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [d, name, y] = value.split(/\s+/);
  const m = months.indexOf(name?.slice(0,3).toLowerCase()) + 1;
  if (m && y) return [y,String(m).padStart(2,"0"),d.padStart(2,"0")].join("-");
  return "";
}
async function fromLocal() {
  if (!target) throw new Error("Pilih tujuan: --supabase atau --sheets.");
  const local = await workbookStore(process.env.TRACKER_LOCAL_DIR);
  try {
    return await local.list();
  } finally {
    local.close();
  }
}

const items = path === "--local" ? await fromLocal() : parse(readFileSync(path), { columns: true, bom: true, trim: true, skip_empty_lines: true })
  .filter(r => Object.values(r).some(Boolean))
  .map((r, i) => {
    const announce = r["Selesai / pengumuman"];
    const time = r["Jam deadline (WIB)"];
    const row = competition.safeParse({
      ...defaults, name: r.Lomba, organizer: r.Penyelenggara, project: r.Project,
      folder: r["Lokasi folder"], status: statusCodes.get(r.Status), start: iso(r.Mulai),
      deadline: iso(r["Deadline submit"]), time: time === "Belum pasti" ? "" : time,
      announcement: iso(announce),
      notes: [r.Catatan, announce && !iso(announce) ? "Pengumuman: " + announce : ""].filter(Boolean).join("\n"),
      url: r.Link || "", submitUrl: r["Link submit"] || "", rules: r.Aturan || "",
    });
    if (!row.success || (r.Mulai && !row.data.start)) throw new Error("Periksa format CSV pada baris " + (i+2));
    return row.data;
  });

const store = createStore(target
  ? targets[target]()
  : await workbookStore(process.env.TRACKER_LOCAL_DIR));
try {
  const key = r => r.name.toLowerCase() + "|" + r.deadline;
  const rows = await store.list();
  const ids = new Set(rows.map(row => row.id));
  const existing = new Set(rows.map(key));
  const added = [];
  for (const item of items) {
    if (ids.has(item.id) || existing.has(key(item))) continue;
    const ok = path === "--local" ? await store.write(null, cells(item)) : await store.save(item, "csv");
    if (!ok) throw new Error("Data berubah. Jalankan impor lagi.");
    existing.add(key(item));
    added.push(path === "--local" ? item : ok);
  }
  if (added.length) {
    const saved = new Map((await store.list()).map(row => [row.id,row.version]));
    if (added.some(row => saved.get(row.id) !== row.version)) {
      throw new Error("Data tujuan berbeda setelah impor. Periksa data di sana.");
    }
  }
  console.log(added.length + " lomba ditambahkan dan diverifikasi. " + (items.length - added.length) + " duplikat dilewati.");
} finally {
  await store.close();
}
