export const statuses = {
  option: "Masih opsi",
  planned: "Belum mulai",
  active: "Sedang jalan",
  sent: "Terkirim",
  waiting: "Tunggu hasil",
  finished: "Selesai",
  dropped: "Batal",
};

export const day = 86_400_000;
export function wibNow(now = Date.now()) {
  return new Date(now + 7 * 3_600_000).toISOString().slice(0, 16);
}

export function shift(date, days) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}

export function daysBetween(start, end) {
  return Math.round((Date.parse(end) - Date.parse(start)) / day);
}

export function pending(row) {
  return ["option", "planned", "active"].includes(row.status);
}

export function countdown(row, now = wibNow()) {
  if (!pending(row)) return statuses[row.status];
  const days = daysBetween(now.slice(0, 10), row.deadline);
  if (days < 0) return "Lewat " + -days + " hari";
  if (days > 0) return days === 1 ? "Besok" : days + " hari lagi";
  if (!row.time) return "Hari ini · jam belum pasti";
  const remaining = (Date.parse(row.deadline + "T" + row.time + "Z") - Date.parse(now + "Z")) / 60000;
  if (remaining <= 0) return "Tenggat lewat";
  return remaining < 60 ? remaining + " menit lagi" : Math.floor(remaining / 60) + " jam lagi";
}

const hosts = {
  "devpost.com": "Devpost", "dorahacks.io": "DoraHacks", "taikai.network": "TAIKAI", "hackquest.io": "HackQuest", "superteam.fun": "Superteam",
  "devfolio.co": "Devfolio", "luma.com": "Luma", "lu.ma": "Luma", "kaggle.com": "Kaggle", "hackster.io": "Hackster", "mlh.io": "MLH",
};
// The platform comes from the links, so the spreadsheet needs no new column.
export function platform(row) {
  for (const link of [row.url, row.submitUrl, row.rulesUrl]) {
    if (!URL.canParse(link)) continue;
    const host = new URL(link).hostname;
    const found = Object.keys(hosts).find(name => host === name || host.endsWith("." + name));
    if (found) return hosts[found];
  }
  return "";
}

// The next action for the owner, or an empty text.
export function followUp(row, now = wibNow()) {
  const today = now.slice(0, 10);
  if (pending(row)) {
    if (row.deadline + "T" + (row.time || "23:59") < now) return "Tenggat lewat. Perbarui status.";
    if (!row.time && daysBetween(today, row.deadline) <= 7) return "Pastikan jam tenggat.";
    return "";
  }
  if (["sent", "waiting"].includes(row.status)) {
    if (row.announcement && row.announcement < today) return "Cek hasil pengumuman.";
    if (!row.submittedAt) return "Catat waktu pengiriman.";
    if (!row.proofUrl) return "Tambahkan bukti pengiriman.";
  }
  return "";
}

export function searchable(row) {
  return [row.name, row.organizer, row.project, platform(row)].join(" ").toLowerCase();
}
