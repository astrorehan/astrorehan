import { countdown, wibNow } from "../tracker/fields.mjs";
import { aiRules, filterRows, fits, modes, projectRules } from "../radar/fields.mjs";
import { dropdown } from "./tracker/menus.js";
import { scrollPills } from "./tracker/scroll.js";

const $ = selector => document.querySelector(selector);
const element = (tag, className = "", text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const format = (date, year) => new Date(date).toLocaleDateString("id-ID", { timeZone: "UTC", day: "numeric", month: "short", ...(year && { year: "numeric" }) });
const clock = at => { const wib = wibNow(Date.parse(at)); return format(wib.slice(0, 10)) + ", " + wib.slice(11) + " WIB"; };
const page = 40;

const panel = $("#radar");
const detail = $("#radar-detail");
const list = $("#radar-list");
let rows = [];
let info = null;
let loadedAt = 0;
let loading = null;
let shown = page;
let open = null;
let force = false;
let poll;
const quick = new Set();
const syncs = [];

// Source text is untrusted. It reaches the page only through textContent and checked links.
function link(url, text, className = "") {
  const node = element("a", className, text);
  if (/^https?:\/\//i.test(url)) node.href = url;
  node.target = "_blank";
  node.rel = "noreferrer noopener";
  return node;
}

async function call(action, data = {}) {
  const get = action === "list";
  const response = await fetch("/api/radar" + (get ? "?offset=" + data.offset : ""), {
    method: get ? "GET" : "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
    body: get ? undefined : JSON.stringify({ action, ...data }),
  });
  if (response.status === 401) {
    location.replace("/tracker");
    throw new Error("Sesi berakhir.");
  }
  const result = await response.json().catch(() => ({ error: "Radar tidak tersedia. Coba lagi nanti." }));
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status, similar: result.similar });
  return result;
}

const answers = {
  online: row => [modes[row.mode] === "Belum pasti" ? "Format?" : modes[row.mode], { online: "yes", offline: "no" }[row.mode] ?? "unknown"],
  solo: row => [{ yes: "Bisa sendiri", no: "Wajib tim" }[row.solo.value] ?? "Sendiri?", row.solo.value],
  indonesia: row => [{ yes: "Indonesia", no: "Bukan untuk Indonesia" }[row.indonesia.value] ?? "Indonesia?", row.indonesia.value],
};
function mark(text, value, tag = "span") {
  const node = element(tag, "mark", text);
  node.dataset.value = value;
  return node;
}
function badge(node, row) {
  node.textContent = row.tracker ? "Di tracker" : row.review === "dismissed" ? "Dilewati" : fits[row.fit];
  node.dataset.fit = row.tracker ? "added" : row.review === "dismissed" ? "closed" : row.fit;
}
const due = row => row.deadline.date ? countdown({ status: "option", deadline: row.deadline.date, time: row.deadline.time }) : "";
const prizeKind = prize => prize.cash === "yes" ? (prize.creditText ? "Tunai dan kredit" : "Tunai") : prize.cash === "no" ? "Bukan tunai" : "Jenis belum pasti";

function filters() {
  return { query: $("#radar-query").value, view: $("#radar-view").value, source: $("#radar-source").value, sort: $("#radar-sort").value,
    ...Object.fromEntries([...quick].map(key => [key, true])) };
}
function draw(row) {
  const node = $("#radar-row").content.firstElementChild.cloneNode(true);
  const part = name => node.querySelector(name);
  node.dataset.id = row.id;
  part(".find-open").textContent = row.name;
  part(".find-meta").textContent = [row.organizer, row.sources.map(item => item.label).join(", ")].filter(Boolean).join(" · ");
  part(".find-summary").textContent = row.summary;
  badge(part(".fit"), row);
  part(".marks").append(...["online", "solo", "indonesia"].map(key => mark(...answers[key](row))));
  part(".find-date strong").textContent = row.deadline.date ? format(row.deadline.date) + (row.deadline.time ? ", " + row.deadline.time : "") : "Belum diketahui";
  part(".find-date small").textContent = row.deadline.date ? due(row) + (row.deadline.time || due(row).includes("jam") ? "" : " · jam belum pasti") : "Cek halaman resmi";
  part(".find-prize span").textContent = row.prize.cashText || row.prize.text || row.prize.creditText || "Belum disebut";
  part(".find-prize small").textContent = prizeKind(row.prize);
  part(".find-open").onclick = () => show(row);
  for (const button of node.querySelectorAll("[data-review]")) {
    const active = row.review === button.dataset.review;
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", button.title + ": " + row.name);
    button.onclick = () => review(row, active ? "new" : button.dataset.review);
  }
  return node;
}
function render() {
  const found = filterRows(rows, filters());
  const active = document.activeElement?.closest?.(".find");
  const selector = active && document.activeElement.className.includes("find-open") ? ".find-open" : "[data-review=" + document.activeElement?.dataset?.review + "]";
  const index = active ? [...list.children].indexOf(active) : -1;
  list.replaceChildren(...found.slice(0, shown).map(draw));
  // Keep the keyboard position. A row that left the list passes the focus to the next one.
  if (active) (list.querySelector('[data-id="' + active.dataset.id + '"]') ?? list.children[Math.min(index, list.children.length - 1)])?.querySelector(selector)?.focus({ preventScroll: true });
  const { query, view, source } = filters();
  const filtered = !!(query || source || quick.size || view !== "open");
  $("#radar-count").textContent = info ? found.length + " lomba" : "";
  $("#radar-empty").hidden = !!found.length;
  $("#radar-reset").hidden = !filtered || !rows.length;
  $("#radar-empty p").textContent = !info ? "Memuat hasil Radar…" : !rows.length ? "Belum ada hasil. Tekan Pindai sekarang untuk mencari lomba."
    : filtered ? "Tidak ada lomba yang cocok dengan filter ini." : "Semua lomba sudah ditinjau. Hasil baru muncul setelah pemindaian berikutnya.";
  const rest = found.length - shown;
  $("#radar-more").hidden = rest <= 0;
  $("#radar-more").textContent = "Tampilkan " + Math.min(rest, page) + " lagi";
  const good = filterRows(rows, { view: "new" }).filter(row => row.fit === "good" && !row.tracker).length;
  $("#radar-new").textContent = good || "";
  $("#radar-new").title = good ? good + " lomba cocok belum ditinjau" : "";
}

const busy = () => info?.run?.status === "running";
function status() {
  const run = info.run;
  const active = busy();
  $("#radar-scan").disabled = active;
  $("#radar-scan").classList.toggle("spinning", active);
  $("#radar-scan span").textContent = active ? "Sedang memindai" : "Pindai sekarang";
  const failed = Object.values(info.sources).filter(item => item.status === "failed").length;
  $("#radar-state").textContent = active ? "Memindai sumber, biasanya kurang dari 4 menit." : !run ? "Belum pernah dipindai."
    : run.status === "failed" ? "Pemindaian terakhir gagal. " + (run.error ?? "") : "Dipindai " + clock(run.finishedAt) + (failed ? " · " + failed + " sumber gagal" : "");
  const items = Object.values(info.sources).map(item => {
    const node = element("li");
    node.dataset.state = item.status ?? "none";
    const text = !item.status ? "Belum dipindai" : ["ok", "partial"].includes(item.status) ? item.count + " lomba" + (item.error ? ". " + item.error : "") : item.error;
    node.append(item.home ? link(item.home, item.label) : element("span", "", item.label), element("small", "", text));
    return node;
  });
  const agent = element("li");
  agent.dataset.state = info.ai.ready && !run?.aiError ? "ok" : info.ai.ready ? "failed" : "off";
  agent.append(element("span", "", "Agen DeepSeek"), element("small", "", !info.ai.ready ? "Belum aktif. Perlu API key di server."
    : run?.aiError || info.ai.model + (run?.analyzed != null ? ", " + run.analyzed + " lomba dibaca" : "")));
  $("#radar-status").replaceChildren(...items, agent);
  clearTimeout(poll);
  if (active) poll = setTimeout(watch, 5000);
}
async function watch() {
  try {
    info = { ...info, ...await call("status") };
    if (busy()) return status();
    await load();
  } catch (error) {
    say(error.message);
    poll = setTimeout(watch, 15_000);
  }
}
function say(text, action, run) {
  const notice = $("#radar-notice");
  notice.replaceChildren(text);
  if (!action) return;
  const button = element("button", "secondary", action);
  button.type = "button";
  button.onclick = () => { notice.replaceChildren(); run(); };
  notice.append(button);
}

function load() {
  return loading ??= (async () => {
    list.setAttribute("aria-busy", "true");
    if (!info) render();
    try {
      const found = [];
      let result;
      do {
        result = await call("list", { offset: found.length });
        found.push(...result.rows);
      } while (result.rows.length && found.length < result.total);
      rows = found;
      info = result;
      loadedAt = Date.now();
      say(result.warning);
      render();
      status();
    } catch (error) {
      say(error.message, "Coba lagi", load);
      if (!info) $("#radar-state").textContent = "Radar belum tersedia.";
      if (!info) $("#radar-empty p").textContent = "Hasil Radar belum bisa dimuat.";
    } finally {
      list.setAttribute("aria-busy", "false");
      loading = null;
    }
  })();
}
function replace(row) {
  const index = rows.findIndex(item => item.id === row.id);
  if (index < 0) rows.push(row);
  else rows[index] = row;
  render();
}

async function review(row, value) {
  const node = list.querySelector('[data-id="' + row.id + '"]');
  node?.setAttribute("aria-busy", "true");
  try {
    replace(await call("review", { id: row.id, review: value }));
    say(row.name + { saved: " disimpan.", dismissed: " dilewati.", new: " dikembalikan." }[value], value === "new" ? "" : "Urungkan", () => review(row, row.review));
    return true;
  } catch (error) {
    node?.removeAttribute("aria-busy");
    say(error.message);
    if (detail.open) $("#radar-error").textContent = error.message;
  }
}

function pairs(target, items) {
  target.replaceChildren(...items.filter(([, value]) => value).flatMap(([label, value, note]) => {
    const answer = element("dd", "", value);
    if (note) answer.append(element("small", "", note));
    return [element("dt", "", label), answer];
  }));
}
const moment = point => point.date ? format(point.date, true) + (point.time ? ", " + point.time : " · jam belum pasti") : "";
const original = point => /^\d{4}-/.test(point.note) ? "" : point.note;
const simple = { yes: "Ya", no: "Tidak", unknown: "Belum pasti" };

function fill(row) {
  open = row;
  $("#radar-title").textContent = row.name;
  badge(detail.querySelector(".fit"), row);
  $("#radar-organizer").textContent = [row.organizer, modes[row.mode]].filter(Boolean).join(" · ");
  const target = $("#radar-open");
  target.hidden = !/^https?:\/\//i.test(row.url);
  if (target.hidden) target.removeAttribute("href");
  else target.href = row.url;
  $("#radar-summary").textContent = row.summary;
  $("#radar-reasons").replaceChildren(...(row.reasons ?? []).map(item => mark(item.text, item.good === true ? "yes" : item.good === false ? "no" : "unknown", "li")));
  pairs($("#radar-dates"), [
    ["Pendaftaran dibuka", moment(row.registrationStart ?? {}), original(row.registrationStart ?? {})],
    ["Pendaftaran ditutup", moment(row.registrationEnd) || "Tidak disebut terpisah", original(row.registrationEnd)],
    ["Mulai pengerjaan", moment(row.buildStart) || "Belum diketahui", original(row.buildStart)],
    ["Tenggat kirim", moment(row.deadline) || "Belum diketahui", original(row.deadline)],
    ["Pengumuman", moment(row.announcement ?? {}), original(row.announcement ?? {})],
  ]);
  pairs($("#radar-prize"), [
    ["Total", row.prize.text || "Belum disebut"],
    ["Tunai", row.prize.cashText !== row.prize.text && row.prize.cashText || { yes: "Ada", no: "Tidak ada", unknown: "Belum pasti" }[row.prize.cash]],
    ["Kredit atau barang", row.prize.creditText !== row.prize.text ? row.prize.creditText : row.prize.text && "Ada"],
  ]);
  pairs($("#radar-rules"), [
    ["Ikut sendiri", simple[row.solo.value], row.solo.note], ["Terbuka untuk Indonesia", simple[row.indonesia.value], row.indonesia.note],
    ["Proyek lama", projectRules[row.oldProject?.value], row.oldProject?.note], ["Pemakaian AI", aiRules[row.aiRule?.value], row.aiRule?.note],
    ["Perkiraan usaha", row.effort ? row.effort.min + "–" + row.effort.max + " jam" : "Belum bisa diperkirakan", row.effort?.reason],
  ]);
  for (const key of ["requirements", "uncertain"]) {
    const part = detail.querySelector("[data-part=" + key + "]");
    part.hidden = !row[key]?.length;
    part.querySelector("ul").replaceChildren(...(row[key] ?? []).map(item => element("li", "", item)));
  }
  $("#radar-evidence").replaceChildren(...(row.evidence ?? []).map(item => {
    const node = element("li");
    node.append(link(item.url, item.label));
    if (item.quote) node.append(element("q", "", item.quote));
    return node;
  }));
  $("#radar-checked").textContent = "Diperiksa " + clock(row.checkedAt) + (row.analysis ? " · dibaca " + row.analysis.model : "");
  if (document.activeElement !== $("#radar-note")) $("#radar-note").value = row.note;
  for (const button of detail.querySelectorAll("[data-review]")) button.hidden = !!row.tracker;
  detail.querySelector("[data-review=dismissed]").textContent = row.review === "dismissed" ? "Kembalikan" : "Lewati";
  detail.querySelector("[data-review=saved]").textContent = row.review === "saved" ? "Batal simpan" : "Simpan untuk nanti";
  $("#radar-deadline").hidden = !!row.deadline.date || !!row.tracker;
  force = false;
  $("#radar-track span").textContent = row.tracker ? "Lihat di kalender" : "Tambah ke tracker";
  $("#radar-track svg").toggleAttribute("hidden", !!row.tracker);
  $("#radar-error").textContent = row.similar && !row.tracker ? "Mirip dengan " + row.similar.name + " (" + format(row.similar.deadline, true) + ") di tracker." : "";
  if (row.similar && !row.tracker) again();
}
function again() {
  force = true;
  $("#radar-track span").textContent = "Tetap tambah";
}
function show(row) {
  fill(row);
  $("#radar-deadline input").value = "";
  detail.showModal();
  detail.querySelector(".editor-scroll").scrollTop = 0;
  $("#radar-close").focus({ preventScroll: true });
  work(async () => {
    const full = await call("get", { id: row.id });
    if (open?.id === row.id) fill(full);
  }, false);
}
// One change at a time. The buttons stay disabled until the server answers.
async function work(run, lock = true) {
  const entry = detail.querySelector(".entry");
  if (lock && entry.getAttribute("aria-busy") === "true") return;
  const buttons = [...detail.querySelectorAll(".entry footer button, #radar-read")];
  if (lock) {
    entry.setAttribute("aria-busy", "true");
    buttons.forEach(button => { button.disabled = true; });
    $("#radar-error").textContent = "";
  }
  try { await run(); } catch (error) {
    $("#radar-error").textContent = error.message;
    if (error.similar) again();
  } finally {
    if (lock) {
      entry.setAttribute("aria-busy", "false");
      buttons.forEach(button => { button.disabled = false; });
    }
  }
}

const calendar = $("#calendar");
function select(focus) {
  const active = location.hash === "#radar";
  panel.hidden = !active;
  calendar.hidden = active;
  $("#radar-notice").hidden = !active;
  for (const tab of document.querySelectorAll("[role=tab]")) {
    const on = (tab.id === "tab-radar") === active;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
  if (active && Date.now() - loadedAt > 5 * 60_000) load();
}
function go(radar) {
  if ((location.hash === "#radar") !== radar) history.pushState(null, "", radar ? "#radar" : location.pathname);
  select(true);
}

function init() {
  scrollPills(detail.querySelector(".editor-scroll"), detail.querySelector(".entry"));
  for (const id of ["view", "source", "sort"]) {
    syncs.push(dropdown($("#radar-" + id)));
    $("#radar-" + id).onchange = () => { shown = page; render(); };
  }
  $("#radar-query").oninput = () => { shown = page; render(); };
  for (const button of document.querySelectorAll("[data-quick]")) button.onclick = () => {
    const key = button.dataset.quick;
    if (!quick.delete(key)) quick.add(key);
    button.setAttribute("aria-pressed", String(quick.has(key)));
    shown = page;
    render();
  };
  $("#radar-reset").onclick = () => {
    quick.clear();
    document.querySelectorAll("[data-quick]").forEach(button => button.setAttribute("aria-pressed", "false"));
    $("#radar-query").value = "";
    $("#radar-view").value = "open";
    $("#radar-source").value = "";
    syncs.forEach(sync => sync());
    render();
    $("#radar-query").focus();
  };
  $("#radar-more").onclick = () => {
    const next = list.children.length;
    shown += page;
    render();
    list.children[next]?.querySelector(".find-open").focus();
  };
  $("#radar-scan").onclick = async () => {
    $("#radar-scan").disabled = true;
    try {
      const result = await call("scan");
      if (result.started) info.run = result.run;
      else say(result.message);
      if (result.run) info.run = result.run;
    } catch (error) { say(error.message); }
    if (info) status();
    else $("#radar-scan").disabled = false;
  };

  const form = $("#radar-link");
  $("#radar-add").onclick = () => {
    form.hidden = !form.hidden;
    $("#radar-add").setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) form.elements["find-url"].focus();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (form.getAttribute("aria-busy") === "true") return;
    form.setAttribute("aria-busy", "true");
    form.querySelector("[role=alert]").textContent = "";
    const [url, name, deadline] = ["url", "name", "deadline"].map(key => form.elements["find-" + key].value);
    try {
      const result = await call("submit", { url, ...(name && { name }), ...(deadline && { deadline: { date: deadline } }) });
      form.reset();
      $("#radar-add").click();
      replace(result.candidate);
      say(result.message || (result.created ? "Tautan masuk ke Radar." : "Lomba ini sudah ada di Radar."));
      show(result.candidate);
    } catch (error) { form.querySelector("[role=alert]").textContent = error.message; }
    form.setAttribute("aria-busy", "false");
  };

  $("#radar-close").onclick = () => detail.close();
  detail.onclose = () => { open = null; };
  for (const button of detail.querySelectorAll("[data-review]")) button.onclick = () => work(async () => {
    const value = open.review === button.dataset.review ? "new" : button.dataset.review;
    if (await review(open, value)) detail.close();
  });
  $("#radar-note").onchange = () => {
    const { id } = open;
    const note = $("#radar-note").value;
    work(async () => {
      replace(await call("review", { id, note }));
      if (open?.id === id) $("#radar-checked").textContent = "Catatan tersimpan.";
    }, false);
  };
  $("#radar-read").onclick = () => work(async () => {
    const { candidate, message } = await call("analyze", { id: open.id });
    replace(candidate);
    fill(candidate);
    $("#radar-error").textContent = message;
  });
  $("#radar-track").onclick = () => {
    if (open.tracker) {
      const { id } = open.tracker;
      detail.close();
      go(false);
      document.dispatchEvent(new CustomEvent("tracker:open", { detail: { id } }));
      return;
    }
    const field = $("#radar-deadline input");
    if (!$("#radar-deadline").hidden && !field.value) {
      $("#radar-error").textContent = "Isi tanggal tenggat dahulu.";
      field.focus();
      return;
    }
    work(async () => {
      const row = open;
      const result = await call("add", { id: row.id, force, ...(field.value && !row.deadline.date && { deadline: field.value }) });
      replace({ ...row, tracker: result.tracker, similar: null });
      if (result.row) document.dispatchEvent(new CustomEvent("tracker:added", { detail: { row: result.row } }));
      detail.close();
      say(result.created ? row.name + " masuk ke tracker." : row.name + " sudah ada di tracker.", "Lihat di kalender", () => {
        go(false);
        document.dispatchEvent(new CustomEvent("tracker:open", { detail: { id: result.tracker.id } }));
      });
    });
  };

  const tabs = [...document.querySelectorAll("[role=tab]")];
  tabs.forEach(tab => {
    tab.onclick = () => go(tab.id === "tab-radar");
    tab.onkeydown = event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      go(tab.id !== "tab-radar");
    };
  });
  window.addEventListener("popstate", () => select());
  window.addEventListener("hashchange", () => select());
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !detail.open) select(); });
  select();
}
if (panel) init();
