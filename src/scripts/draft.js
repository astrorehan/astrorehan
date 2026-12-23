const $ = selector => document.querySelector(selector);
const element = (tag, className = "", text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  if (tag === "button") node.type = "button";
  return node;
};
const entry = $("#entry");
const box = $("#draft");
const result = $("#draft-result");
const fields = ["name", "organizer", "project", "start", "announcement", "deadline", "time", "rules", "url", "rulesUrl", "notes"];
let automatic = {};
let block = "";
let image = "";
let job = null;
let picks = 0;

// Replace only empty fields and earlier automatic values. The owner's own text stays.
function fill(values) {
  let kept = false;
  for (const [name, value] of Object.entries(values)) {
    const field = entry.elements.namedItem(name);
    if (field.value && field.value !== automatic[name]) {
      kept ||= !!value && field.value !== value;
      continue;
    }
    field.value = value;
    automatic[name] = field.value;
  }
  entry.dispatchEvent(new Event("input"));
  return kept;
}

const ideaText = idea => ["Ide proyek: " + idea.title, idea.pitch, idea.fit && "Kecocokan: " + idea.fit,
  idea.steps.length && "Langkah:\n" + idea.steps.map(step => "- " + step).join("\n"), idea.risk && "Risiko: " + idea.risk].filter(Boolean).join("\n");

function choose(idea) {
  const notes = entry.elements.namedItem("notes");
  const own = notes.value !== (automatic.notes ?? "");
  const rest = (block && notes.value.startsWith(block) ? notes.value.slice(block.length) : notes.value).trim();
  block = idea ? ideaText(idea) : "";
  notes.value = [block, rest].filter(Boolean).join("\n\n").slice(0, 8000);
  if (!own) automatic.notes = notes.value;
  fill({ project: idea?.title ?? "" });
}

function openRow(row, text) {
  const line = element("p", "draft-warning", text + " ");
  const button = element("button", "", "Buka");
  button.onclick = () => document.dispatchEvent(new CustomEvent("tracker:open", { detail: { id: row.id } }));
  line.append(button);
  return line;
}

function show(data) {
  if (data.recognized) {
    // The default date is not a real deadline.
    const kept = fill(Object.fromEntries(fields.map(name => [name, name === "project" ? "" : data.draft[name] ?? ""])));
    block = "";
    if (kept) data.messages.push("Isian yang sudah Anda ubah tidak diganti.");
  } else fill({ url: data.draft.url, name: data.draft.name });

  const parts = [element("strong", "", data.recognized ? "Draft terisi. Periksa, lalu simpan." : "Info lomba belum cukup.")];
  if (data.tracker) parts.push(openRow(data.tracker, "Lomba ini sudah ada di tracker: " + data.tracker.name + "."));
  else if (data.similar) parts.push(openRow(data.similar, "Mirip dengan lomba di tracker: " + data.similar.name + "."));
  const lines = [...data.reasons.filter(item => item.good === false).map(item => item.text), ...data.messages];
  if (data.uncertain.length) lines.push(data.uncertain.length + " hal perlu dicek. Daftarnya ada di Catatan.");
  if (lines.length) {
    const list = element("ul", "plain-list");
    list.append(...lines.map(text => element("li", "", text)));
    parts.push(list);
  }
  if (data.shortLinks.length) {
    const line = element("p", "draft-short", "Tautan di post: ");
    for (const url of data.shortLinks) {
      if (!/^https:\/\//.test(url)) continue;
      const link = element("a", "", url.replace("https://", ""));
      Object.assign(link, { href: url, target: "_blank", rel: "noreferrer noopener" });
      line.append(link, " ");
    }
    parts.push(line);
  }
  if (data.ideas.length) {
    const group = element("fieldset", "draft-ideas");
    group.append(element("legend", "", data.ideas.length > 1 ? "Pilih ide proyek" : "Ide proyek"));
    const options = data.ideas.length > 1 ? [...data.ideas, null] : data.ideas;
    options.forEach((idea, i) => {
      const label = element("label");
      const input = element("input");
      Object.assign(input, { type: options.length > 1 ? "radio" : "checkbox", name: "draft-choice", checked: options.length === 1 });
      input.setAttribute("form", "draft-form");
      input.onchange = () => choose(input.checked ? idea : null);
      const text = element("span");
      text.append(element("b", "", idea ? idea.title : "Tanpa ide"));
      if (idea) text.append(element("small", "", idea.pitch));
      if (idea?.fit) text.append(element("small", "", idea.fit));
      label.append(input, text);
      group.append(label);
      if (!idea) input.checked = true;
      if (options.length === 1) choose(idea);
    });
    parts.push(group);
  }
  result.replaceChildren(...parts);
  result.hidden = false;
}

function busy(on) {
  box.setAttribute("aria-busy", String(on));
  $("#draft-make").disabled = on;
  $("#draft-status").textContent = on ? "Membaca sumber. Biasanya 5 sampai 20 detik…" : "";
}

function pick(url) {
  image = url;
  $("#draft-picked").hidden = !url;
  if (url) $("#draft-preview").src = url;
  else $("#draft-preview").removeAttribute("src");
  $("#draft-file").value = "";
}

// Phone screenshots are large. A smaller JPEG still has readable text.
async function readImage(file) {
  const turn = ++picks;
  $("#draft-error").textContent = "";
  $("#draft-more").open = true;
  try {
    const bitmap = await createImageBitmap(file);
    let url = "";
    for (const [side, quality] of [[2000, .86], [1500, .75], [1100, .65]]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = element("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      url = canvas.toDataURL("image/jpeg", quality);
      if (url.length < 2_900_000) break;
    }
    bitmap.close();
    if (turn === picks) pick(url);
  } catch {
    if (turn === picks) $("#draft-error").textContent = "Gambar ini tidak bisa dibaca. Coba format JPG atau PNG.";
  }
}

async function make() {
  if (job) return;
  $("#draft-error").textContent = "";
  // The share menu of an app often gives text and a link together.
  const typed = $("#draft-url").value.trim();
  const found = typed.match(/https?:\/\/\S+/i)?.[0] ?? (/^[a-z\d-]+(\.[a-z\d-]+)+([/?#]\S*)?$/i.test(typed) ? "https://" + typed : "");
  const around = found ? typed.replace(found, "").trim() : "";
  if (typed && (!found || !URL.canParse(found))) {
    $("#draft-error").textContent = "Tautan tidak valid.";
    return;
  }
  const text = [around.length > 20 ? around : "", $("#draft-text").value.trim()].filter(Boolean).join("\n\n").slice(0, 12_000);
  if (!found && !text && !image) {
    $("#draft-error").textContent = "Isi tautan, teks, atau gambar dahulu.";
    return;
  }
  const ideas = $("#draft-ideas").checked;
  const idea = $("#draft-idea").value.trim();
  const current = job = new AbortController();
  busy(true);
  result.hidden = true;
  try {
    const response = await fetch("/api/radar", {
      method: "POST", cache: "no-store", signal: current.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "draft", ...(found && { url: found }), ...(text && { text }), ...(image && { image }), ideas, ...(ideas && idea && { idea }) }),
    });
    if (response.status === 401) return location.replace("/tracker");
    const data = await response.json().catch(() => ({ error: "Draft belum bisa dibuat. Coba lagi nanti." }));
    if (job !== current) return;
    if (!response.ok) throw new Error(data.error);
    show(data);
  } catch (error) {
    if (job === current) $("#draft-error").textContent = error.name === "TypeError" ? "Koneksi terputus. Coba lagi." : error.message;
  } finally {
    if (job === current) {
      job = null;
      busy(false);
    }
  }
}

function reset() {
  job?.abort();
  job = null;
  picks++;
  automatic = {};
  block = "";
  pick("");
  $("#draft-form").reset();
  $("#draft-more").open = false;
  $("#draft-idea-field").hidden = true;
  $("#draft-error").textContent = "";
  result.hidden = true;
  result.replaceChildren();
  busy(false);
}

if (box) {
  document.addEventListener("tracker:editor", event => {
    reset();
    box.hidden = !event.detail.fresh;
    automatic.deadline = entry.elements.namedItem("deadline").value;
  });
  $("#editor").addEventListener("close", reset);
  $("#draft-form").onsubmit = event => { event.preventDefault(); make(); };
  $("#draft-ideas").onchange = event => { $("#draft-idea-field").hidden = !event.target.checked; };
  $("#draft-file").onchange = event => { if (event.target.files[0]) readImage(event.target.files[0]); };
  $("#draft-unpick").onclick = () => { picks++; pick(""); };
  $("#editor").addEventListener("paste", event => {
    const file = [...event.clipboardData.files].find(item => item.type.startsWith("image/"));
    if (box.hidden || !file) return;
    event.preventDefault();
    readImage(file);
  });
}
