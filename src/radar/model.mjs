import { createHash } from "node:crypto";
import { z } from "zod";
import { daysBetween, wibNow } from "../tracker/fields.mjs";
import { assess, aiRules, known, modes, projectRules, sources } from "./fields.mjs";

// Source text is untrusted. Remove control, zero-width and direction characters, then limit the length.
export function clean(value, max = 240) {
  return String(value ?? "").normalize("NFC")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max).trim();
}
export function safeLink(value, base) {
  try {
    const url = new URL(value, base);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password && url.href.length <= 2048 ? url.href : "";
  } catch { return ""; }
}

const text = max => z.string().transform(value => clean(value, max));
const link = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2048)]);
const answer = z.strictObject({ value: z.enum(["yes", "no", "unknown"]), note: text(400).default("") });
const day = z.iso.date().refine(value => value >= "2000-01-01" && value <= "2200-12-31");
export const point = z.strictObject({
  date: z.union([z.literal(""), day]).describe("Tanggal WIB, YYYY-MM-DD"),
  time: z.union([z.literal(""), z.iso.time({ precision: -1 })]).default("").describe("HH:mm WIB. Kosongkan jika jam atau zona waktu belum pasti."),
  note: text(240).default("").describe("Teks waktu asli dari sumber"),
}).refine(value => value.date || !value.time, "Jam perlu tanggal.");
const rule = values => z.strictObject({ value: z.enum(Object.keys(values)), note: text(500).default("") });

export const facts = z.strictObject({
  name: text(240), organizer: text(240), url: link, rulesUrl: link,
  mode: z.enum(Object.keys(modes)),
  solo: answer.describe("Boleh ikut sendiri"), indonesia: answer.describe("Terbuka untuk peserta dari Indonesia"),
  inviteOnly: z.boolean(),
  registrationStart: point, registrationEnd: point, buildStart: point, deadline: point, announcement: point,
  prize: z.strictObject({
    text: text(400).default(""), cash: z.enum(["yes", "no", "unknown"]).default("unknown"),
    cashText: text(300).default("").describe("Hadiah uang, stablecoin, atau token"),
    creditText: text(300).default("").describe("Kredit layanan, voucher, atau barang"),
  }),
  requirements: z.array(text(300)).max(12),
  oldProject: rule(projectRules), aiRule: rule(aiRules),
  effort: z.strictObject({ min: z.number().int().min(1).max(500), max: z.number().int().min(1).max(500), reason: text(300).default("") })
    .refine(value => value.min <= value.max),
  summary: text(700),
  uncertain: z.array(text(300)).max(12),
  evidence: z.array(z.strictObject({ label: text(120), url: link, quote: text(500).default("") })).max(12),
}).partial();

export const pointFields = ["registrationStart", "registrationEnd", "buildStart", "deadline", "announcement"];

// Convert an exact instant to WIB. The original zone stays in the note.
export function exact(value, note = "") {
  const at = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) return undefined;
  const wib = wibNow(at);
  return { date: wib.slice(0, 10), time: wib.slice(11), note: clean(note, 240) };
}
export const dateOnly = (date, note = "") => date ? { date, time: "", note: clean(note, 240) } : undefined;

const platforms = [
  [/^(?:www\.)?dorahacks\.io$/, /^\/hackathon\/([^/]+)/, m => "dorahacks.io/hackathon/" + m[1]],
  [/^(?:www\.)?taikai\.network$/, /\/([^/]+)\/hackathons\/([^/]+)/, m => "taikai.network/" + m[1] + "/" + m[2]],
  [/^(?:www\.)?hackquest\.io$/, /\/hackathons\/([^/]+)/, m => "hackquest.io/" + m[1]],
  [/^(?:earn\.)?superteam\.fun$/, /\/listings?\/(?:(?:bounty|hackathon|project)\/)?([^/]+)/, m => "superteam.fun/" + m[1]],
  [/^(?:www\.)?kaggle\.com$/, /^\/(?:competitions|c)\/([^/]+)/, m => "kaggle.com/" + m[1]],
];

// Two links to the same event page give the same key. A bare home page gives none, because many events can share it.
export function linkKey(value) {
  let url;
  try { url = new URL(value); } catch { return ""; }
  if (!/^https?:$/.test(url.protocol)) return "";
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { path = url.pathname; }
  for (const [site, pattern, key] of platforms) {
    if (!site.test(url.hostname.toLowerCase())) continue;
    const match = path.match(pattern);
    return match ? key(match).toLowerCase() : "";
  }
  if (/\.(devpost\.com|devfolio\.co)$/.test(host)) return host;
  path = path.replace(/\/(index\.html?)?$/, "").toLowerCase();
  const id = [...url.searchParams].filter(([key]) => !/^(utm_|ref|source|fbclid|gclid|lang)/i.test(key)).map(pair => pair.join("=")).sort().join("&");
  return path || id ? host + path + (id ? "?" + id : "") : "";
}

const filler = new Set("a an and at by for from in of on the to with hackathon hackathons hack buildathon challenge contest competition online virtual global edition".split(" "));
function words(name) {
  const all = clean(name).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const useful = all.filter(word => !filler.has(word) && !/^20\d\d$/.test(word));
  return new Set(useful.length ? useful : all);
}
function overlap(a, b) {
  const shared = [...a].filter(word => b.has(word)).length;
  return { equal: shared === a.size && shared === b.size, ratio: shared / (a.size + b.size - shared || 1), inside: shared >= 2 && shared === Math.min(a.size, b.size) };
}
// Many listings add a tagline after a colon, dash or bar.
const heads = name => [name, String(name).split(/\s*[:|–—]\s*/)[0]].map(words);

// "same" is safe to merge. "similar" only warns.
export function match(a, b) {
  const keys = new Set(a.links.map(linkKey).filter(Boolean));
  if (b.links.some(value => keys.has(linkKey(value)))) return "same";
  // A missing name says nothing about the event.
  if (!a.name || !b.name) return "";
  const pairs = heads(a.name).flatMap(x => heads(b.name).map(y => overlap(x, y)));
  const gap = a.deadline && b.deadline ? Math.abs(daysBetween(a.deadline, b.deadline)) : null;
  if (overlap(words(a.name), words(b.name)).equal && (gap === null || gap <= 3)) return "same";
  if (gap === null) return pairs.some(pair => pair.equal) ? "similar" : "";
  if (gap <= 1 && pairs[0].ratio >= .75) return "same";
  if (gap <= 3 && pairs.some(pair => pair.equal || pair.ratio >= .6 || pair.inside)) return "similar";
  return "";
}

const sentences = value => clean(value, 40_000).split(/(?<=[.!?])\s+|\n+/).map(item => item.trim()).filter(item => item.length > 8);
const first = (list, pattern) => list.find(item => pattern.test(item) && item.length <= 600)?.slice(0, 380);

// Simple reading of the source text. It always keeps the sentence as the evidence.
export function readText(value) {
  const list = sentences(value);
  const out = {};
  const soloNo = first(list, /\bteams? (?:of|must have|with|size:?) (?:at least |minimum |min\.? )?(?:2|two|3|three)\b|\bno solo\b|\bsolo (?:entries|participants?) (?:are )?not\b/i);
  const soloYes = first(list, /\bsolo\b|\bindividuals? (?:and|or|\/)|\bindividually\b|\bas an individual\b|\bteams? of (?:up to|1|one)\b|\b1\s?(?:-|–|to)\s?\d+ (?:people|members|participants)\b|^anyone\b/i);
  if (soloNo && !soloYes) out.solo = { value: "no", note: soloNo };
  else if (soloYes) out.solo = { value: soloNo ? "unknown" : "yes", note: soloYes };
  const exclusion = first(list, /\b(?:except|exclud\w+|not (?:open|available|eligible)|ineligible|prohibited)\b.*\bindonesia\b/i);
  const open = first(list, /\bindonesia\b|\bworldwide\b|\bglobally\b|\banywhere in the world\b|\ball countries\b|\bany country\b|\bopen to (?:everyone|anyone|participants from)\b|\binternational (?:participants|teams|applicants)\b/i);
  if (exclusion) out.indonesia = { value: "no", note: exclusion };
  else if (open) out.indonesia = { value: "yes", note: open };
  const fresh = first(list, /only work (?:done|created|completed) during|must be (?:new|newly|original and new)|newly created|(?:created|built|developed) (?:during|within) the (?:hackathon|submission|contest|event)|no (?:pre-?existing|prior) (?:projects?|work)/i);
  const old = first(list, /existing (?:projects?|code|products?|applications?|apps?)|pre-?existing|prior work|previously (?:built|submitted)/i);
  if (fresh) out.oldProject = { value: "new_only", note: fresh };
  else if (old) out.oldProject = { value: "unknown", note: old };
  const ai = first(list, /\b(?:AI|LLMs?|generative|ChatGPT|Copilot)\b.*\b(?:tools?|generated|assist\w*|disclos\w*|permitted|allowed|prohibited|banned)\b/);
  if (ai) out.aiRule = { value: "unknown", note: ai };
  const credit = first(list, /\b(?:credits?|vouchers?|swag|subscriptions?)\b.*(?:\$|\d|prize|win|receive)|(?:\$|prize|win|receive).*\b(?:credits?|vouchers?|swag)\b/i);
  if (credit) out.prize = { text: "", cash: "unknown", cashText: "", creditText: credit.slice(0, 300) };
  return out;
}

const signals = [
  [/smart contracts?|testnet|mainnet|on-?chain|solidity|soroban/i, 10, "kontrak atau integrasi blockchain"],
  [/\bvideo\b|\bdemo\b/i, 4, "video atau demo"],
  [/hardware|circuit|arduino|raspberry|\bboard\b|\brobot/i, 14, "perangkat keras"],
  [/pitch deck|slides?\b|presentation/i, 3, "presentasi"],
  [/paper|report|write-?up|whitepaper/i, 5, "laporan tertulis"],
  [/live link|deployed|hosted|public(?:ly)? (?:url|link)|working (?:app|product|prototype)/i, 5, "aplikasi yang berjalan"],
  [/repositor|github|source code/i, 2, "repositori kode"],
];
function estimate(value) {
  let hours = 10;
  const found = [];
  for (const [pattern, add, label] of signals) if (pattern.test(value)) { hours += add; found.push(label); }
  if (!found.length) return undefined;
  return { min: hours, max: Math.round(hours * 1.9), reason: "Perkiraan kasar dari permintaan: " + found.slice(0, 4).join(", ") + "." };
}

export const digest = value => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex").slice(0, 24);
// The database changes the key order, so equal ranks need a fixed order.
const ranked = candidate => Object.values(candidate.finds).sort((a, b) => rank(b) - rank(a) || (a.source < b.source ? -1 : 1));
export const sourceText = candidate => ranked(candidate).map(find => find.text).filter(Boolean).join("\n\n");
const rank = find => sources[find.source]?.rank ?? 0;
export const links = candidate => [
  ...Object.values(candidate.finds).flatMap(find => [find.url, find.facts.url, find.facts.rulesUrl]),
  candidate.manual?.facts.url, candidate.manual?.facts.rulesUrl,
].filter(Boolean);

const blank = { date: "", time: "", note: "" };

// Combine every layer at read time. No layer overwrites another one in storage.
export function present(candidate, now = wibNow()) {
  const finds = ranked(candidate);
  const manual = candidate.manual?.facts;
  const ai = candidate.ai?.facts;
  const listed = finds.map(find => find.facts);
  const read = readText(sourceText(candidate));
  const layers = [manual, ...listed, ai, read].filter(Boolean);
  const pick = (key, fallback, order = layers) => order.find(layer => layer[key] !== undefined && layer[key] !== "")?.[key] ?? fallback;
  const pickAnswer = key => layers.map(layer => layer[key]).find(known) ??
    layers.map(layer => layer[key]).find(item => item?.note) ?? { value: "unknown", note: "" };

  const row = {
    id: candidate.id, name: pick("name", "Tanpa nama"), organizer: pick("organizer", ""),
    url: pick("url", finds[0]?.url ?? ""), rulesUrl: pick("rulesUrl", ""),
    mode: layers.map(layer => layer.mode).find(mode => mode && mode !== "unknown") ?? "unknown",
    solo: pickAnswer("solo"), indonesia: pickAnswer("indonesia"), oldProject: pickAnswer("oldProject"), aiRule: pickAnswer("aiRule"),
    inviteOnly: layers.some(layer => layer.inviteOnly),
    // The internal agent writes Indonesian text, so its summary comes before the listing text.
    summary: pick("summary", "", [manual, ai, ...listed].filter(Boolean)),
    requirements: [manual, ai, ...listed].find(layer => layer?.requirements?.length)?.requirements ?? [],
    effort: pick("effort", estimate(sourceText(candidate)) ?? null, [manual, ai].filter(Boolean)),
  };
  const conflicts = [];
  for (const key of pointFields) {
    const points = [manual, ...listed, ai].map(layer => layer?.[key]).filter(item => item?.date);
    let chosen = points[0];
    // A lower layer may know the hour of the same date.
    if (chosen && !chosen.time) chosen = points.find(item => item.time && Math.abs(daysBetween(item.date, chosen.date)) <= 1) ?? chosen;
    row[key] = chosen ?? blank;
    const other = chosen && points.find(item => Math.abs(daysBetween(item.date, chosen.date)) > 1);
    if (other && key === "deadline") conflicts.push("Sumber lain menulis tenggat " + other.date + ". Cocokkan dengan halaman resmi.");
  }
  const prizes = layers.map(layer => layer.prize).filter(Boolean);
  row.prize = {
    text: prizes.find(prize => prize.text)?.text ?? "",
    cash: prizes.find(prize => prize.cash !== "unknown")?.cash ?? "unknown",
    cashText: prizes.find(prize => prize.cashText)?.cashText ?? "",
    creditText: prizes.find(prize => prize.creditText)?.creditText ?? "",
  };

  const doubts = [...conflicts];
  if (!row.deadline.date) doubts.push("Tenggat belum diketahui.");
  else if (!row.deadline.time) doubts.push("Jam dan zona waktu tenggat belum pasti. Anggap tenggat lebih awal.");
  if (!row.registrationEnd.date) doubts.push("Batas pendaftaran tidak disebut terpisah.");
  if (!known(row.solo)) doubts.push("Aturan ikut sendiri belum pasti.");
  if (!known(row.indonesia)) doubts.push("Syarat negara untuk Indonesia belum pasti.");
  if (row.prize.cash === "unknown") doubts.push("Belum jelas apakah hadiahnya tunai atau kredit.");
  if (!known(row.oldProject)) doubts.push("Aturan proyek lama belum pasti.");
  if (!known(row.aiRule)) doubts.push("Aturan pemakaian AI belum pasti.");
  row.uncertain = [...new Set([...doubts, ...[manual, ...listed, ai].flatMap(layer => layer?.uncertain ?? [])])].slice(0, 14);

  const evidence = [];
  const seen = new Set();
  for (const item of [
    ...(manual?.evidence ?? []), { label: "Tautan kiriman", url: manual?.url ?? "", quote: "" },
    ...finds.map(find => ({ label: sources[find.source].label, url: find.url, quote: "" })),
    ...listed.flatMap(layer => layer.evidence ?? []), ...(ai?.evidence ?? []),
  ]) {
    const key = item.url + "|" + item.quote;
    if (!item.url || seen.has(key)) continue;
    seen.add(key);
    evidence.push(item);
  }
  row.evidence = evidence.slice(0, 16);
  row.sources = finds.map(find => ({ id: find.source, label: sources[find.source].label, url: find.url, checkedAt: find.at }));
  if (manual) row.sources.push({ id: "manual", label: sources.manual.label, url: manual.url ?? row.url, checkedAt: candidate.manual.at });
  row.checkedAt = [...finds.map(find => find.at), candidate.manual?.at].filter(Boolean).sort().at(-1) ?? candidate.created;
  row.firstSeen = candidate.created;
  row.analysis = candidate.ai ? { model: candidate.ai.model, at: candidate.ai.at } : null;
  row.review = candidate.review;
  row.note = candidate.note;
  return { ...row, ...assess(row, now) };
}

export const comparable = row => ({ name: row.name, deadline: row.deadline.date, links: [row.url, row.rulesUrl, ...row.sources.map(item => item.url)] });
export const trackerItem = row => ({
  name: row.name, deadline: row.deadline,
  links: [row.url, row.rulesUrl, row.submitUrl, ...(row.notes + "\n" + row.rules).match(/https?:\/\/[^\s)<>"']+/g) ?? []].filter(Boolean),
});

const time = value => value.date + (value.time ? " " + value.time + " WIB" : " (jam belum pasti)");

// Build the tracker row. Fields without a column go into the rules and notes.
export function trackerRow(row, extra = {}) {
  const deadline = extra.deadline || row.deadline.date;
  const start = row.buildStart.date && (!deadline || row.buildStart.date <= deadline) ? row.buildStart.date : "";
  // After a complete reading, a loose sentence for an unknown rule only adds noise.
  const detail = item => item.note && (item.value !== "unknown" || !row.analysis) ? ". " + item.note : "";
  const lines = list => list.filter(Boolean).join("\n").slice(0, 7900);
  return {
    name: row.name, organizer: row.organizer, project: extra.project ?? "", status: extra.status ?? "option",
    start, deadline, time: extra.time ?? (extra.deadline && extra.deadline !== row.deadline.date ? "" : row.deadline.time),
    announcement: row.announcement.date, url: row.url, rulesUrl: row.rulesUrl,
    rules: lines([
      "Format: " + modes[row.mode] + (row.solo.value === "yes" ? ", bisa sendiri" : row.solo.value === "no" ? ", wajib tim" : ", aturan tim belum pasti"),
      row.indonesia.value === "yes" ? "Terbuka untuk Indonesia" : "Syarat negara: cek lagi",
      "Proyek lama: " + projectRules[row.oldProject.value] + detail(row.oldProject),
      "Aturan AI: " + aiRules[row.aiRule.value] + detail(row.aiRule),
      ...row.requirements.map(item => "- " + item),
    ]),
    notes: lines([
      row.registrationEnd.date && "Pendaftaran sampai " + time(row.registrationEnd),
      row.prize.text && "Hadiah: " + row.prize.text,
      row.prize.cashText && "Tunai: " + row.prize.cashText,
      row.prize.creditText && "Kredit atau barang: " + row.prize.creditText,
      row.effort && "Perkiraan usaha: " + row.effort.min + "–" + row.effort.max + " jam",
      row.note && "Catatan: " + row.note,
      row.uncertain.length && "Perlu dicek: " + row.uncertain.map(item => item.replace(/[.\s]*$/, ".")).join(" "),
      "Dari Lomba Radar, diperiksa " + wibNow(Date.parse(row.checkedAt)).replace("T", " ") + " WIB",
      ...[...new Set(row.evidence.map(item => item.url))].slice(0, 6),
    ]),
  };
}
