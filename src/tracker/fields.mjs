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
