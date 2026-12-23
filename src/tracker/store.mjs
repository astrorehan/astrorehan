import { createHash, randomUUID } from "node:crypto";
import { competition, defaults, identity } from "./schema.mjs";
import { statuses } from "./fields.mjs";

export const columns = {
  name: "Lomba", organizer: "Penyelenggara", project: "Proyek", folder: "Lokasi folder",
  status: "Status", start: "Mulai", deadline: "Tenggat", time: "Jam WIB", announcement: "Pengumuman",
  submittedAt: "Dikirim WIB", url: "Laman lomba", rulesUrl: "Panduan", submitUrl: "Link submit",
  proofUrl: "Bukti", rules: "Aturan", notes: "Catatan", id: "ID", updatedBy: "Sumber", updatedAt: "Diperbarui UTC",
};
export const header = Object.values(columns);
const keys = Object.keys(columns);
const statusCodes = new Map(Object.entries(statuses).map(([code,name]) => [name,code]));

export function cells(row) {
  return keys.map(key => key === "status" ? statuses[row.status] : row[key]);
}

export function fromCells(values) {
  const row = Object.fromEntries(keys.map((key,i) => [key, values[i] ?? ""]));
  return { ...row, status: statusCodes.get(row.status) };
}

// The revision also changes when the owner edits a cell in Sheets or Supabase.
function revision(values) {
  const hex = createHash("sha256").update(JSON.stringify(values)).digest("hex");
  return [hex.slice(0,8),hex.slice(8,12),"8"+hex.slice(13,16),"a"+hex.slice(17,20),hex.slice(20,32)].join("-");
}

export function records(table) {
  const [labels, ...data] = table;
  if (JSON.stringify(labels) !== JSON.stringify(header)) throw new Error("Kolom Tracker tidak sesuai.");
  const ids = new Set();
  return data.map(values => {
    const row = fromCells(values);
    const { id, updatedBy, updatedAt, ...fields } = row;
    const version = revision(cells(row));
    if (!competition.safeParse(fields).success || !identity.safeParse({id,version}).success ||
        !Number.isFinite(Date.parse(updatedAt)) || ids.has(id)) throw new Error("Baris Tracker tidak valid.");
    ids.add(id);
    return { ...row, version };
  });
}

export function createStore(db) {
  async function find({ id, version }, cached) {
    const matches = r => r.id === id && r.version === version;
    // Both backends compare the complete previous row again under the write lock.
    return cached?.find(matches) ?? (await db.list()).find(matches);
  }
  async function save(data, source, previous) {
    const row = {
      ...competition.parse({ ...defaults, ...data }), id: previous?.id ?? randomUUID(),
      updatedAt: new Date().toISOString(), updatedBy: source,
    };
    const ok = await db.write(previous ? cells(previous) : null, cells(row));
    return ok ? { ...row, version: revision(cells(row)) } : null;
  }
  return {
    ...db, save,
    async change({ id, version, changes }, source, cached) {
      const previous = await find({ id, version }, cached);
      if (!previous) return null;
      const values = Object.fromEntries(Object.keys(defaults).map(key => [key, previous[key]]));
      return save({ ...values, ...changes }, source, previous);
    },
    async remove(ref, cached) {
      const row = await find(ref, cached);
      return row && await db.write(cells(row), null) ? 1 : 0;
    },
  };
}
