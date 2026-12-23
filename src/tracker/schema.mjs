import { z } from "zod";
import { statuses } from "./fields.mjs";

const text = z.string().trim().max(240);
const notes = z.string().trim().max(8000);
const link = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2048)]);
const date = z.iso.date().refine(d => d >= "1900-01-01" && d <= "2200-12-31");
const optionalDate = z.union([z.literal(""),date]);

export const fields = z.strictObject({
  name: text.min(1),
  organizer: text,
  project: text,
  folder: z.string().trim().max(1024),
  status: z.enum(Object.keys(statuses)),
  start: optionalDate,
  deadline: date.describe("Tanggal tenggat WIB, YYYY-MM-DD"),
  time: z.union([z.literal(""), z.iso.time({ precision: -1 })]).describe("HH:mm WIB. Kosongkan jika belum pasti."),
  announcement: optionalDate,
  submittedAt: z.union([z.literal(""), z.iso.datetime({local:true, precision:-1}).refine(v => v.length === 16)])
    .describe("Waktu pengiriman sebenarnya, YYYY-MM-DDTHH:mm WIB"),
  url: link,
  rulesUrl: link,
  submitUrl: link,
  proofUrl: link,
  rules: notes,
  notes,
});
export const create = fields.partial().required({ name: true, deadline: true });
export const identity = z.strictObject({ id: z.uuid(), version: z.uuid() });
export const update = identity.extend({ changes: fields.partial().refine(value => Object.keys(value).length > 0) });

export const defaults = Object.fromEntries(Object.keys(fields.shape).map(key => [key, key === "status" ? "option" : ""]));
export const competition = fields.refine(row => !row.start || row.start <= row.deadline, {
  message: "Tanggal mulai melewati tenggat.", path: ["start"],
});

// One event can have several entries for different projects. Only an exact repeat is a duplicate.
const plain = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
export function duplicate(data, rows) {
  return rows.find(row => plain(row.name) === plain(data.name) && row.deadline === data.deadline && plain(row.project) === plain(data.project));
}
