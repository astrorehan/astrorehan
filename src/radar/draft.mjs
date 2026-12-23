import { wibNow } from "../tracker/fields.mjs";
import { clean, facts, links, linkKey, match, present, safeLink, sourceText } from "./model.mjs";
import { open, reader } from "./net.mjs";
import { allowedForAI, host, mentions, newCandidate, publicError, refusing } from "./scan.mjs";
import { officialPage, postLink, readPost } from "./sources.mjs";

const social = /(^|\.)(x|twitter|t|instagram|facebook|fb|threads|tiktok|linkedin|lnkd|youtube|youtu|discord|whatsapp|wa|telegram)\.(com|co|net|in|be|gg|me)$/;
// The first link that can be the event page. A screenshot often shows a link without https.
export function eventLink(text) {
  for (const [, before, found] of text.matchAll(/(^|[^\w@./-])((?:https?:\/\/|www\.)[^\s<>"'()]+|(?:[a-z\d-]+\.)+[a-z]{2,}\/[^\s<>"'()]+)/gi)) {
    const url = safeLink((/^https?:/i.test(found) ? "" : "https://") + found.replace(/[.,;:!?…]+$/, ""));
    if (url && !found.endsWith("…") && !social.test(host(url))) return url;
  }
  return "";
}
// Refusing sites still give a usable name in the link.
const linkName = url => {
  if (!url || social.test(host(url))) return "";
  const name = /\.devpost\.com$/.test(host(url)) ? host(url).split(".")[0] : linkKey(url).split(/[/?]/).slice(1).findLast(part => /[a-z]{3}/.test(part)) ?? "";
  return clean(name.replace(/[-_]+/g, " "), 120);
};
const hint = " A short post or poster that announces or promotes a competition counts as a competition. Also return \"officialUrl\": the web address of the official event page, copied exactly from the text or a part heading. Use \"\" if no address is clearly official. The source can have several parts, each with a heading line \"### Part\". Earlier parts are more important. Use only parts about the same event and the same year as the first part that names an event. If the first part lists several events or editions, choose the next one that is still open. If parts disagree about a date, use the official page and mention it in \"uncertain\".";

// Build a complete draft from a link, a text or a screenshot. It saves nothing.
export async function buildDraft({ url = "", text = "", image, ideas, idea }, { ai, fetcher = open, candidates, now = Date.now() }) {
  const at = new Date(now).toISOString();
  const today = wibNow(now).slice(0, 10);
  const messages = [];
  const parts = [];
  const add = (label, link, body) => { if (body) parts.push({ label, url: link, text: body }); };

  add("text from the user", "", clean(text, 9000));
  if (image) add("screenshot from the user", "", await ai.transcribe(image));
  if (image && parts.at(-1)?.label !== "screenshot from the user") messages.push("Tidak ada teks yang terbaca di gambar.");
  const post = postLink(url);
  let short = [];
  if (post) {
    try {
      const found = await readPost(fetcher, post);
      short = found.short;
      add("post on X", post, found.text);
    } catch (error) { messages.push(publicError(error) + " Tempel isi post atau tangkapan layarnya."); }
  }
  let link = post || social.test(host(url)) ? "" : url;
  if (!link && url && !post) messages.push("Situs ini tidak bisa dibaca otomatis. Tempel isi post atau tangkapan layarnya.");
  link ||= eventLink(parts.map(part => part.text).join("\n"));

  const known = link && candidates.find(item => match({ name: "", deadline: "", links: links(item) }, { name: "", deadline: "", links: [link] }) === "same");
  const candidate = known ? structuredClone(known) : newCandidate(at);
  let title = "";
  async function readPage(target) {
    try {
      const { title: name, ...page } = await officialPage(reader(fetcher), target.replace(/^http:/, "https:"));
      candidate.finds.page = { ...page, at };
      title = name;
      if (!page.ai) messages.push("Situs ini tidak mengizinkan isinya dibaca AI, jadi isi dari halaman ini terbatas.");
    } catch (error) { messages.push("Halaman " + host(target) + " tidak terbaca: " + publicError(error)); }
  }
  if (link && refusing.test(host(link))) messages.push(host(link) + " menolak akses otomatis, jadi draft memakai sumber lain.");
  else if (link) await readPage(link);

  const sources = () => {
    const allowed = Object.values(allowedForAI(candidate).finds).filter(find => find.text).sort((a, b) => Number(b.source === "page") - Number(a.source === "page"));
    return [...parts, ...allowed.map(find => ({ label: find.source === "page" ? "official page" : "listing", url: find.url, text: find.text }))];
  };
  const joined = () => sources().map(part => "### Part: " + part.label + (part.url ? " " + part.url : "") + "\n" + part.text).join("\n\n");
  const read = name => {
    const list = sources();
    return ai.extract({ name, text: joined(), today, hint, max: 24_000, url: has => list.find(part => has(part.text))?.url || "" });
  };

  let data = null;
  if (!ai) messages.push("API key DeepSeek belum aktif, jadi hanya data dasar yang terisi.");
  else {
    const label = () => data?.name || (known ? present(candidate, wibNow(now)).name : "") || title || (link ? linkName(link) : "");
    if (joined().length >= 60) data = await read(label());
    // A post or a poster rarely has the rules. Look for the event page on the web.
    const name = label();
    const thin = !data?.deadline || !data.prize || !data.solo || !candidate.finds.page;
    if (name && thin) {
      const results = await ai.search((data?.name ? "\"" + clean(name, 120) + "\"" : clean(name, 120)) + " " + clean(data?.organizer, 60) + " hackathon competition rules eligibility prizes deadline -site:devpost.com -site:dorahacks.io", 8)
        .catch(error => { if (error.code === "fatal") throw error; return []; });
      const hits = results.filter(item => !refusing.test(host(item.url)) && !social.test(host(item.url)) && (!link || linkKey(item.url) !== linkKey(link)) && mentions(item.text, name)).slice(0, 3);
      hits.forEach((hit, i) => { candidate.finds["search" + (i || "")] = { source: "search", url: hit.url, facts: {}, text: clean(hit.text, 5000), at }; });
      if (hits.length) data = await read(name) ?? data;
      if (!link && data?.url) {
        link = data.url;
        // The first reading came from other sites. Read the event page itself when it allows that.
        if (!refusing.test(host(link)) && !social.test(host(link))) {
          await readPage(link);
          if (candidate.finds.page?.text && mentions(candidate.finds.page.text, name)) data = await read(name) ?? data;
          else delete candidate.finds.page;
        }
        messages.push("Tautan lomba ditemukan dari isi sumber dan pencarian web. Pastikan ini halaman resmi.");
      } else if (hits.length && !link) messages.push("Halaman resmi belum pasti. Tautan yang terisi berasal dari pencarian web.");
    }
    if (!data) messages.push(post && parts.length ? "Post ini tidak memuat info lomba yang cukup. Jika infonya ada di gambar atau post yang dikutip, tempel teks atau tangkapan layarnya."
      : "Isi sumber belum cukup untuk mengenali lomba. Tempel teks pengumumannya, lalu coba lagi.");
    candidate.ai = data && { facts: data, at, model: ai.model, hash: "" };
  }

  const found = candidate.finds.search?.url;
  const main = known ? "" : link || found || post || url;
  const fallback = !data?.name && !Object.values(candidate.finds).some(find => find.facts.name) && (title || linkName(link || url));
  candidate.manual = { by: "owner", at, facts: facts.parse({
    ...candidate.manual?.facts, ...(main && { url: main }), ...(fallback && { name: fallback }),
    evidence: [...(post ? [{ label: "Post X", url: post, quote: "" }] : []), ...(candidate.manual?.facts.evidence ?? [])].slice(0, 12),
  }) };
  if (data && post && !link && short.length) messages.push("Tautan pendek di post tidak dibuka otomatis. Buka tautannya, lalu tempel alamat halaman lomba agar data lebih lengkap.");

  const row = present(candidate, wibNow(now));
  if (row.name === "Tanpa nama") row.name = "";
  const empty = !data && !known;
  if (!row.deadline.date) { if (!empty) messages.push("Tenggat belum ditemukan. Isi tanggalnya sebelum menyimpan."); }
  else if (row.deadline.date < today) messages.push("Tenggat lomba ini sudah lewat.");

  let list = [];
  if (ideas && ai && (data || known)) {
    const brief = JSON.stringify({ name: row.name, summary: row.summary, requirements: row.requirements, deadline: row.deadline.date, prize: row.prize.text, oldProject: row.oldProject, aiRule: row.aiRule });
    try { list = await ai.ideas({ text: brief + "\n\n" + (joined() || sourceText(allowedForAI(candidate))), idea, today }); }
    catch (error) {
      if (error.code === "fatal") throw error;
      messages.push("Ide belum bisa dibuat. Coba lagi.");
    }
  }
  return { row, empty, messages: [...new Set(messages)], ideas: list, short: link ? [] : short };
}
