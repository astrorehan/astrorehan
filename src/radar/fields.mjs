import { daysBetween, wibNow } from "../tracker/fields.mjs";

// Labels and scoring shared by the server, the agent tools and the browser.
export const sources = {
  devpost: { label: "Devpost", home: "https://devpost.com/hackathons", rank: 4 },
  taikai: { label: "TAIKAI", home: "https://taikai.network/hackathons", rank: 4 },
  hackquest: { label: "HackQuest", home: "https://www.hackquest.io/hackathons", rank: 4 },
  superteam: { label: "Superteam Earn", home: "https://superteam.fun/earn", rank: 4 },
  devfolio: { label: "Devfolio", home: "https://devfolio.co/hackathons", rank: 4 },
  devgrants: { label: "DevGrants Daily", home: "https://devgrantsdaily.com/type/hackathon/", rank: 3 },
  page: { label: "Halaman resmi", home: "", rank: 3 },
  search: { label: "Pencarian web", home: "", rank: 1 },
  manual: { label: "Kiriman manual", home: "", rank: 5 },
};
export const scanned = ["devpost", "taikai", "hackquest", "superteam", "devfolio", "devgrants", "search"];

export const reviews = { new: "Belum ditinjau", saved: "Disimpan", dismissed: "Dilewati" };
export const fits = { good: "Cocok", check: "Perlu dicek", poor: "Kurang cocok", closed: "Sudah tutup" };
export const modes = { online: "Online", hybrid: "Hybrid", offline: "Tatap muka", unknown: "Belum pasti" };
export const projectRules = {
  allowed: "Boleh proyek lama", conditional: "Boleh dengan syarat", new_only: "Harus karya baru", unknown: "Belum pasti",
};
export const aiRules = { allowed: "Boleh pakai AI", conditional: "Boleh dengan syarat", forbidden: "Dilarang", unknown: "Belum pasti" };

export const hasTime = point => !!(point?.date && point.time);
export const known = answer => !!answer && answer.value !== "unknown";

// A date without an hour stays open for the whole day, because the real hour is not known.
export function closed(row, now = wibNow()) {
  const { date, time } = row.deadline ?? {};
  return !!date && date + "T" + (time || "23:59") < now;
}

// Rules only. Every point has a reason that the owner can read.
export function assess(row, now = wibNow()) {
  const reasons = [];
  let score = 0;
  let blocked = false;
  const mark = (points, text, good) => {
    score += points;
    reasons.push({ text, good });
  };
  if (row.mode === "online") mark(25, "Online", true);
  else if (row.mode === "offline") { mark(0, "Tatap muka", false); blocked = true; }
  else mark(8, row.mode === "hybrid" ? "Sebagian tatap muka" : "Format belum pasti", null);

  if (row.solo?.value === "yes") mark(20, "Bisa sendiri", true);
  else if (row.solo?.value === "no") { mark(0, "Wajib tim", false); blocked = true; }
  else mark(8, "Aturan ikut sendiri belum pasti", null);

  if (row.indonesia?.value === "yes") mark(20, "Terbuka untuk Indonesia", true);
  else if (row.indonesia?.value === "no") { mark(0, "Tidak terbuka untuk Indonesia", false); blocked = true; }
  else mark(8, "Syarat negara belum pasti", null);

  if (row.inviteOnly) { mark(0, "Khusus undangan", false); blocked = true; }

  if (row.prize?.cash === "yes") mark(20, "Ada hadiah tunai", true);
  else if (row.prize?.cash === "no") mark(4, "Tanpa hadiah tunai", false);
  else mark(8, "Jenis hadiah belum pasti", null);

  if (!row.deadline?.date) mark(0, "Tenggat belum diketahui", null);
  else {
    const days = daysBetween(now.slice(0, 10), row.deadline.date);
    if (days >= 14) mark(15, days + " hari lagi", true);
    else if (days >= 5) mark(11, days + " hari lagi", true);
    else if (days >= 2) mark(5, "Hanya " + days + " hari lagi", null);
    else mark(0, "Tenggat sangat dekat", false);
  }
  const registration = row.registrationEnd;
  const late = registration?.date && registration.date + "T" + (registration.time || "23:59") < now;
  if (late) { mark(0, "Pendaftaran sudah tutup", false); blocked = true; }

  const sure = row.mode === "online" && row.solo?.value === "yes" && row.indonesia?.value === "yes" && !!row.deadline?.date;
  const fit = closed(row, now) ? "closed" : blocked ? "poor" : sure ? "good" : "check";
  return { fit, score: fit === "closed" ? 0 : blocked ? Math.min(score, 30) : score, reasons };
}

const compare = {
  score: (a, b) => b.score - a.score || compare.deadline(a, b),
  deadline: (a, b) => (a.deadline.date || "9").localeCompare(b.deadline.date || "9") || a.name.localeCompare(b.name),
  newest: (a, b) => b.firstSeen.localeCompare(a.firstSeen) || compare.score(a, b),
};

// `view` hides decisions that are already made. An explicit choice shows them again.
export function filterRows(rows, filter = {}) {
  const words = (filter.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const view = filter.view || "open";
  return rows.filter(row => {
    if (view === "open" && (row.review === "dismissed" || row.tracker || ["poor", "closed"].includes(row.fit))) return false;
    if (["saved", "dismissed", "new"].includes(view) && row.review !== view) return false;
    if (view === "added" && !row.tracker) return false;
    if (filter.fit && row.fit !== filter.fit) return false;
    if (filter.source && !row.sources.some(item => item.id === filter.source)) return false;
    if (filter.online && row.mode !== "online") return false;
    if (filter.solo && row.solo.value !== "yes") return false;
    if (filter.indonesia && row.indonesia.value !== "yes") return false;
    if (filter.cash && row.prize.cash !== "yes") return false;
    if (filter.deadlineAfter && !(row.deadline.date >= filter.deadlineAfter)) return false;
    if (filter.deadlineBefore && !(row.deadline.date && row.deadline.date <= filter.deadlineBefore)) return false;
    const text = [row.name, row.organizer, row.summary, row.prize.text, ...row.sources.map(item => item.label)].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  }).sort(compare[filter.sort] ?? compare.score);
}
