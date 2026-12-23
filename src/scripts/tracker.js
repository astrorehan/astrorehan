import { statuses, pending, wibNow, shift, daysBetween, countdown, followUp, searchable } from "../tracker/fields.mjs";
import { dateMenu, dropdown } from "./tracker/menus.js";
import { scrollPills } from "./tracker/scroll.js";

const $ = selector => document.querySelector(selector);
function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
const format = (date, options) => new Date(date).toLocaleDateString("id-ID", { timeZone: "UTC", ...options });
const short = date => format(date, { day: "numeric", month: "short" });
const long = date => format(date, { day: "numeric", month: "long", year: "numeric" });
const today = () => wibNow().slice(0,10);

async function request(method = "GET", data) {
  const response = await fetch("/api/competitions", {
    method, cache: "no-store", headers: { "Content-Type": "application/json" },
    body: data && JSON.stringify(data),
  });
  if (response.status === 401) {
    location.replace("/tracker");
    throw new Error("Sesi berakhir.");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return method === "GET" ? { rows: result, kind: response.headers.get("X-Tracker-Store"), age: 0 } : result;
}

const timeline = $("#timeline");
const editor = $("#editor");
const form = $("#entry");
const tracker = $(".tracker");
let rows = [];
let editing = null;
let loadId = 0;
let loaded = false;
let loadFailed = false;
let start = shift(today(), -2);
let length = Number($("#range").value);
let lastSync = 0;
let renderedAt;
let syncStatus, syncFilter;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const updates = "BroadcastChannel" in window ? new BroadcastChannel("tracker-updates") : null;
const sorted = items => items.sort((a,b) => Number(pending(b)) - Number(pending(a)) ||
  (a.deadline + (a.time || "24")).localeCompare(b.deadline + (b.time || "24")));

function render(effect = "") {
  // Keep the toolbar under the pointer even if filtering removes most of the page.
  tracker.style.minHeight = window.scrollY > 0 ? Math.ceil(innerHeight + window.scrollY) + "px" : "";
  const end = shift(start, length - 1);
  const current = today();
  const now = wibNow();
  renderedAt = now;
  const filter = $("#filter").value;
  const query = $("#query").value.trim().toLowerCase();
  const visible = rows.filter(r =>
    (!filter || r.status === filter || (filter === "open" && pending(r)) || (filter === "follow" && followUp(r,now))) &&
    searchable(r).includes(query)
  );
  $("#wib-date").textContent = format(current,{weekday:"long"}) + ", " + long(current) + " · WIB";
  const sameMonth = start.slice(0,7) === end.slice(0,7);
  $("#period").textContent = sameMonth
    ? Number(start.slice(8)) + "–" + long(end)
    : (start.slice(0,4) === end.slice(0,4) ? short(start) : short(start) + " " + start.slice(0,4)) + " – " + short(end) + " " + end.slice(0,4);
  $("#jump").setAttribute("aria-label","Pilih tanggal, " + $("#period").textContent);
  const nearest = rows.find(r => pending(r) && (r.deadline > current ||
    (r.deadline === current && (!r.time || r.time > now.slice(11)))));
  const soon = $("#soon");
  soon.hidden = !nearest;
  if (nearest) {
    $("#soon-title").textContent = "Terdekat · " + nearest.name;
    $("#soon-time").textContent = countdown(nearest,now);
    soon.title = nearest.name + " · " + long(nearest.deadline) + (nearest.time ? " · " + nearest.time + " WIB" : "");
    soon.onclick = () => openEditor(nearest);
  }

  const focused = document.activeElement;
  const previous = focused?.closest(".track")?.dataset.id;
  const restore = focused?.closest(".days") ? [...focused.parentElement.children].indexOf(focused) : -1;
  timeline.replaceChildren();
  timeline.style.setProperty("--count", length);
  const header = element("div", "track dates");
  const corner = element("div", "frozen", "Lomba");
  corner.append(element("span","total",visible.length));
  header.append(corner);
  const days = element("div", "days");
  for (let i = 0; i < length; i++) {
    const date = shift(start,i);
    const day = element("button", date === current ? "today" : "");
    if (date === current) day.setAttribute("aria-current","date");
    if ([0,6].includes(new Date(date).getUTCDay())) day.classList.add("weekend");
    day.append(element("small", "", format(date,{weekday:"short"})),element("b", "", +date.slice(8)));
    day.title = "Tambah lomba dengan tenggat " + long(date);
    day.setAttribute("aria-label", day.title);
    day.onclick = () => openEditor(null,date);
    days.append(day);
  }
  header.append(days);
  timeline.append(header);
  const todayIndex = daysBetween(start,current);
  if (todayIndex >= 0 && todayIndex < length) {
    const line = element("div", "today-line");
    line.style.setProperty("--index", todayIndex + .5);
    timeline.append(line);
  }
  for (const row of visible) {
    const track = element("div", "track");
    track.dataset.id = row.id;
    track.dataset.status = row.status;
    if (pending(row) && (row.deadline < current || (row.deadline === current && row.time && row.time <= now.slice(11)))) track.classList.add("overdue");
    const name = element("button","frozen");
    const label = element("span", "track-name", row.name);
    name.title = row.name;
    const status = track.classList.contains("overdue") ? "Tenggat lewat" : statuses[row.status];
    name.append(label,element("small","tag",status),element("small","due", short(row.deadline) + (row.time ? " · " + row.time : " · jam belum pasti")));
    if (filter === "follow") name.append(element("small","follow",followUp(row,now)));
    name.onclick = () => openEditor(row);
    const lane = element("div", "lane");
    const from = daysBetween(start, row.start || row.deadline);
    const due = daysBetween(start, row.deadline);
    const announcement = row.announcement ? daysBetween(start, row.announcement) : null;
    if (from < length && due >= 0) {
      const bar = element("button", "bar");
      bar.title = row.name + " · " + long(row.deadline) + " · " + countdown(row);
      bar.setAttribute("aria-label", bar.title);
      bar.style.left = Math.max(0,from) * 100 / length + "%";
      bar.style.right = Math.max(0,length-due-1) * 100 / length + "%";
      if (due < length) {
        bar.classList.add("ends");
        bar.append(element("i","pin"));
      }
      if (from < 0) bar.classList.add("continues");
      if (Math.min(due+1,length)-Math.max(0,from) > 2) bar.append(element("span","",countdown(row,now)));
      bar.onclick = () => openEditor(row);
      lane.append(bar);
    }
    if (announcement !== null && announcement >= 0 && announcement < length) {
      if (announcement > due) {
        const wait = element("i","waiting-line");
        wait.style.left = Math.max(0,due+1) * 100 / length + "%";
        wait.style.right = (length-announcement-.5) * 100 / length + "%";
        lane.append(wait);
      }
      const mark = element("button", "announcement");
      mark.title = "Pengumuman " + row.name + " · " + long(row.announcement);
      mark.setAttribute("aria-label",mark.title);
      mark.style.left = (announcement + .5) * 100 / length + "%";
      mark.append(element("i","diamond"));
      mark.onclick = () => openEditor(row);
      lane.append(mark);
    }
    if (!lane.children.length) {
      const target = due < 0 && announcement !== null && announcement >= length ? announcement : due;
      const jump = element("button", "offscreen", target < 0 ? "← " + short(row.deadline) : short(shift(start,target)) + " →");
      if (target >= length) jump.classList.add("later");
      jump.onclick = () => navigate(shift(start,target-2));
      lane.append(jump);
    }
    track.append(name,lane);
    timeline.append(track);
  }
  $("#empty").hidden = !!visible.length;
  $("#empty").textContent = rows.length ? "Tidak ada lomba yang cocok." : "Belum ada lomba. Pilih tanggal untuk menambah lomba.";
  if (!loaded) $("#empty").textContent = loadFailed ?
    "Jadwal belum tersedia. Tekan Muat ulang untuk mencoba lagi." : "Memuat jadwal lomba…";
  if (previous) {
    const selector = focused.matches(".bar,.announcement,.offscreen") ? "." + focused.classList[0] : "button.frozen";
    const track = timeline.querySelector('[data-id="' + previous + '"]');
    (track?.querySelector(selector) || track?.querySelector("button"))?.focus({preventScroll:true});
  }
  if (restore >= 0) days.children[restore]?.focus({preventScroll:true});
  if (!effect || reduced.matches) return;
  const slide = effect === "back" || effect === "forward";
  const offset = effect === "back" ? 18 : -18;
  if (slide) $("#period").animate([{opacity:.2, translate:offset+"px 0"},{opacity:1,translate:"0 0"}],{duration:220});
  const targets = timeline.querySelectorAll(slide ? ".days,.lane" : ".bar,.diamond,.offscreen");
  targets.forEach((target,i) => target.animate([
    slide ? {opacity:.2, translate:offset+"px 0"} : {opacity:0, clipPath:"inset(0 100% 0 0 round 8px)"},
    slide ? {opacity:1, translate:"0 0"} : {opacity:1, clipPath:"inset(0 -16px -16px -16px round 8px)"},
  ], {duration:slide ? 230 : 420,delay:Math.min(i,9)*(slide ? 8 : 32),easing:"cubic-bezier(.2,.75,.25,1)",fill:"backwards"}));
}

function navigate(first) {
  const direction = first < start ? "back" : "forward";
  start = first;
  render(direction);
  $(".scroller").scrollLeft = 0;
}
function openEditor(row, deadline = today()) {
  editing = row;
  form.reset();
  $("#form-title").textContent = row ? "Detail lomba" : "Tambah lomba";
  $("#error").textContent = "";
  $("#delete").hidden = !row;
  $("#follow").textContent = row ? followUp(row) : "";
  $("#follow").hidden = !$("#follow").textContent;
  const source = { mcp:"Agen MCP", owner:"Pemilik", csv:"Impor CSV", migration:"Migrasi lokal" };
  $("#updated").textContent = row ? source[row.updatedBy] + " · " +
    new Date(row.updatedAt).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}) + " WIB" : "";
  for (const [key,value] of Object.entries(row || {deadline})) {
    const field = form.elements.namedItem(key);
    if (field) field.value = value;
  }
  updateLinks();
  syncStatus();
  document.dispatchEvent(new CustomEvent("tracker:editor", { detail: { fresh: !row } }));
  editor.showModal();
  $(".editor-scroll").scrollTop = 0;
  form.elements.namedItem("name").focus({preventScroll:true});
}
function updateLinks() {
  for (const link of form.querySelectorAll("[data-link]")) {
    const input = form.elements.namedItem(link.dataset.link);
    link.hidden = !input.value || !input.validity.valid || !/^https?:\/\//i.test(input.value);
    if (link.hidden) link.removeAttribute("href");
    else link.href = input.value;
  }
}
function display({ rows: items, kind, age }) {
  const latest = sorted(items);
  const changed = !loaded || latest.length !== rows.length ||
    latest.some((item,i) => rows[i]?.version !== item.version);
  rows = latest;
  const initial = !loaded;
  loaded = true;
  lastSync = Date.now() - age;
  $("#storage").textContent = { supabase: "Supabase", sheets: "Google Sheets" }[kind] ?? "Spreadsheet lokal";
  $("#synced").textContent = wibNow(lastSync).slice(11);
  $("#synced").dateTime = new Date(lastSync).toISOString();
  $("#synced").title = "Terakhir diperiksa pada " + $("#synced").textContent + " WIB";
  if (changed || renderedAt !== wibNow()) render(initial ? "enter" : "");
  $("#notice").textContent = "";
}

async function load() {
  const id = ++loadId;
  $("#reload").disabled = true;
  $(".scroller").setAttribute("aria-busy","true");
  if (!loaded) {
    loadFailed = false;
    render();
  }
  try {
    const snapshot = await request();
    if (id !== loadId) return;
    display(snapshot);
  } catch (err) {
    if (id !== loadId) return;
    $("#storage").textContent = loaded ? "Data terakhir" : "Gagal memuat";
    if (!loaded) {
      loadFailed = true;
      render();
    }
    $("#notice").textContent = err.message;
  } finally {
    if (id === loadId) {
      $("#reload").disabled = false;
      $(".scroller").setAttribute("aria-busy","false");
    }
  }
}

async function save(remove = false) {
  if (form.getAttribute("aria-busy") === "true") return;
  form.setAttribute("aria-busy","true");
  const buttons = form.querySelectorAll("button");
  buttons.forEach(b => b.disabled = true);
  $("#error").textContent = "";
  try {
    const data = Object.fromEntries(new FormData(form));
    const ref = editing && { id: editing.id, version: editing.version };
    if (data.start && data.start > data.deadline && !remove) throw new Error("Tanggal mulai melewati tenggat.");
    const result = remove ? await request("DELETE",ref) : editing
      ? await request("PATCH",{ ...ref,changes:data }) : await request("POST",data);
    ++loadId;
    $("#reload").disabled = false;
    $(".scroller").setAttribute("aria-busy","false");
    rows = rows.filter(row => row.id !== editing?.id);
    editor.close();
    if (!remove) {
      rows = sorted([...rows, result]);
      $("#filter").value = "";
      syncFilter();
      $("#query").value = "";
      if (data.deadline < start || data.deadline >= shift(start,length)) {
        start = shift(data.deadline,-2);
        $(".scroller").scrollLeft = 0;
      }
    }
    render("saved");
    updates?.postMessage("changed");
    if (!loaded) load();
  } catch (err) {
    $("#error").textContent = err.message;
  } finally {
    form.setAttribute("aria-busy","false");
    buttons.forEach(b => b.disabled = false);
  }
}

function init() {
  window.addEventListener("scroll", () => {
    if (window.scrollY <= 0 && tracker.style.minHeight) tracker.style.minHeight = "";
  }, {passive:true});
  scrollPills($(".scroller"), timeline, true);
  scrollPills($(".editor-scroll"),form);
  for (const field of form.querySelectorAll("textarea")) scrollPills(field,field);
  syncStatus = dropdown($("#status"));
  syncFilter = dropdown($("#filter"));
  dropdown($("#range"));
  dateMenu($("#jump"), () => start, navigate);
  $("#now").onclick = () => navigate(shift(today(), -2));
  $("#back").onclick = () => navigate(shift(start,-length));
  $("#forward").onclick = () => navigate(shift(start,length));
  $("#range").onchange = event => { length = Number(event.target.value); navigate(start); };
  $("#filter").onchange = $("#query").oninput = () => {
    render("filter");
    $(".scroller").scrollTop = 0;
  };
  $("#reload").onclick = load;
  $("#add").onclick = () => openEditor(null);
  $("#close").onclick = () => editor.close();
  editor.oncancel = event => {
    if (form.getAttribute("aria-busy") === "true") event.preventDefault();
  };
  $("#mark").onclick = () => {
    form.elements.namedItem("status").value = "sent";
    syncStatus();
    form.elements.namedItem("submittedAt").value ||= wibNow();
  };
  $("#delete").onclick = () => {
    if (confirm("Hapus lomba “" + editing.name + "”?")) save(true);
  };
  form.oninput = updateLinks;
  form.onsubmit = e => { e.preventDefault(); save(); };
  window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
  const refresh = () => {
    if (!document.hidden && !editor.open && !$("#reload").disabled && Date.now()-lastSync >= 10000) load();
  };
  document.addEventListener("visibilitychange", refresh);
  editor.addEventListener("close",refresh);
  if (updates) updates.onmessage = () => { lastSync = 0; refresh(); };
  setInterval(refresh,20000);
  // The Radar tab adds a row and can open it here.
  document.addEventListener("tracker:added", event => {
    ++loadId;
    $("#reload").disabled = false;
    $(".scroller").setAttribute("aria-busy","false");
    rows = sorted([...rows.filter(row => row.id !== event.detail.row.id),event.detail.row]);
    render();
    updates?.postMessage("changed");
    if (!loaded) load();
  });
  document.addEventListener("tracker:open", async event => {
    const find = () => rows.find(row => row.id === event.detail.id);
    if (!find()) await load();
    const row = find();
    if (!row) return;
    navigate(shift(row.deadline,-2));
    openEditor(row);
  });
  const cached = $("#dashboard").dataset.snapshot;
  if (cached) {
    display(JSON.parse(cached));
    delete $("#dashboard").dataset.snapshot;
    refresh();
  } else load();
}
if ($("#dashboard")) init();
