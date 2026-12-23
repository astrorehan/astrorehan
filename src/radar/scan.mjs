import { randomUUID } from "node:crypto";
import { shift, wibNow } from "../tracker/fields.mjs";
import { sources, scanned } from "./fields.mjs";
import { clean, comparable, links, linkKey, match, present, sourceText } from "./model.mjs";
import { reader, SourceError } from "./net.mjs";
import { adapters, officialPage } from "./sources.mjs";

export const lockTime = 6 * 60_000;
const budget = 230_000;
// These hosts answer automated requests with a challenge. Respect that and use other sources.
export const refusing = /(^|\.)(devpost\.com|dorahacks\.io)$/;
const direct = /(^|\.)(taikai\.network|hackquest\.io|superteam\.fun|devfolio\.co)$/;
const days = (from, to) => (to - Date.parse(from ?? 0)) / 86_400_000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export const running = (state, now = Date.now()) => state.run?.status === "running" && now - Date.parse(state.run.startedAt) < lockTime;

export function newCandidate(at) {
  return { id: randomUUID(), created: at, finds: {}, ai: null, manual: null, review: "new", note: "" };
}
const summary = candidate => {
  const row = present(candidate);
  return { ...comparable(row), links: links(candidate) };
};

// Two entries of the same site with different links are different events, even with similar names.
const separate = (candidate, find) => {
  const old = candidate.finds[find.source];
  return old && !["page", "search"].includes(find.source) && linkKey(old.url) !== linkKey(find.url);
};
export function locate(candidates, item, find) {
  for (const candidate of candidates) {
    if (find && separate(candidate, find)) continue;
    if (match(summary(candidate), item) === "same") return candidate;
  }
  return null;
}

export function merge(state, finds, at) {
  let added = 0;
  let updated = 0;
  const known = new Map(state.candidates.map(candidate => [candidate, summary(candidate)]));
  for (const { ended, ai, title, ...find } of finds) {
    const item = { name: find.facts.name, deadline: find.facts.deadline?.date ?? "", links: [find.url, find.facts.url, find.facts.rulesUrl].filter(Boolean) };
    if (ended) state.ended[find.url] = at;
    let candidate = [...known].find(([entry, value]) => !separate(entry, find) && match(value, item) === "same")?.[0];
    if (!candidate) {
      if (ended) continue;
      candidate = newCandidate(at);
      state.candidates.push(candidate);
      added++;
    } else updated++;
    candidate.finds[find.source] = { ...find, at };
    known.set(candidate, summary(candidate));
  }
  return { added, updated };
}

export function prune(state, now = Date.now()) {
  const today = wibNow(now).slice(0, 10);
  state.candidates = state.candidates.filter(candidate => {
    const row = present(candidate);
    const keep = candidate.review === "saved" ? 60 : 14;
    if (row.deadline.date) return row.deadline.date >= shift(today, -keep);
    return candidate.review === "saved" || days(row.checkedAt, now) < 30;
  }).slice(-600);
  state.ended = Object.fromEntries(Object.entries(state.ended).sort((a, b) => b[1].localeCompare(a[1])).slice(0, 500));
  state.history = state.history.slice(0, 12);
}

async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}
export const publicError = error => error instanceof SourceError ? error.message
  : error?.name === "ZodError" || error instanceof SyntaxError ? "Bentuk data sumber berubah." : "Sumber tidak bisa dihubungi.";

const nameWords = name => clean(name).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
export function mentions(text, name) {
  const words = nameWords(name).filter(word => !/^(hackathon|challenge|the|and|for|20\d\d)$/.test(word));
  const body = text.toLowerCase();
  return words.length > 0 && words.filter(word => body.includes(word)).length / words.length >= .75;
}

export const allowedForAI = candidate => ({ ...candidate, finds: Object.fromEntries(Object.entries(candidate.finds).filter(([, find]) => find.ai !== false)) });
export const needsAnalysis = (candidate, ai) => {
  const text = sourceText(allowedForAI(candidate));
  return text.length >= 200 && candidate.ai?.hash !== ai.hash(text);
};

export const host = value => { try { return new URL(value).hostname.toLowerCase(); } catch { return ""; } };
const official = (row, force) => [row.url, row.rulesUrl].find(url => url.startsWith("https:") && !refusing.test(host(url)) && (force || !direct.test(host(url))));
const pageDue = (candidate, row, now) => !!official(row) && days(candidate.pageTried ?? candidate.finds.page?.at, now) >= 4;
const thin = candidate => Object.values(candidate.finds).filter(find => find.source !== "search").reduce((sum, find) => sum + find.text.length, 0) < 700;
const searchDue = (candidate, now) => thin(candidate) && days(candidate.searchTried ?? candidate.finds.search?.at, now) >= 10;

// Complete one candidate: official page, then web search, then the DeepSeek reading.
export async function enrich(candidate, { read, ai, now = Date.now(), force = false }) {
  const patch = { id: candidate.id, finds: {}, errors: [] };
  const draft = structuredClone(candidate);
  const at = new Date(now).toISOString();
  const row = present(draft);
  const target = official(row, force);
  if (target && (force || pageDue(draft, row, now))) {
    patch.pageTried = at;
    try {
      const { title, ...page } = await officialPage(read, target);
      // A login page or a different event must not become evidence.
      if (mentions(page.text, row.name)) draft.finds.page = patch.finds.page = { ...page, at };
    } catch (error) { patch.errors.push({ step: "page", text: publicError(error), code: error.code }); }
  }
  if (!ai) return patch;
  if (force ? thin(draft) : searchDue(draft, now)) {
    patch.searchTried = at;
    const results = await ai.search("\"" + clean(row.name, 120) + "\" " + clean(row.organizer, 60) + " hackathon rules eligibility prizes deadline -site:devpost.com -site:dorahacks.io", 6);
    const hit = results.find(item => !refusing.test(host(item.url)) && mentions(item.text, row.name));
    if (hit) draft.finds.search = patch.finds.search = { source: "search", url: hit.url, facts: {}, text: hit.text, at };
  }
  const text = sourceText(allowedForAI(draft));
  const hash = ai.hash(text);
  if (text.length < 200 || (!force && draft.ai?.hash === hash)) return patch;
  const found = await ai.extract({ name: row.name, text, url: draft.finds.page?.url ?? Object.values(draft.finds)[0]?.url ?? row.url, today: wibNow(now).slice(0, 10) });
  patch.ai = { facts: found ?? { uncertain: ["DeepSeek menilai halaman ini mungkin bukan lomba."] }, at, model: ai.model, hash };
  return patch;
}
export function applyPatch(state, patch) {
  const candidate = state.candidates.find(item => item.id === patch.id);
  if (!candidate) return;
  Object.assign(candidate.finds, patch.finds);
  for (const key of ["ai", "pageTried", "searchTried"]) if (patch[key]) candidate[key] = patch[key];
}

function queries(now) {
  const month = offset => new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + offset, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const skip = " -site:devpost.com -site:dorahacks.io -site:devgrantsdaily.com";
  return [
    "online hackathon open worldwide individuals can enter cash prizes submission deadline " + month(1) + skip,
    "official AI developer challenge online solo participants welcome prizes deadline " + month(2) + skip,
    "lomba hackathon online nasional individu pendaftaran " + month(1) + skip,
  ];
}
async function discover(state, ai, custom, now, stop) {
  const known = new Set(state.candidates.flatMap(links).map(linkKey).filter(Boolean));
  const pages = new Map();
  for (const query of custom ? [clean(custom, 300)] : queries(now)) {
    for (const item of await ai.search(query, 8)) {
      const key = linkKey(item.url);
      if (key && !known.has(key) && !refusing.test(new URL(item.url).hostname)) pages.set(key, item);
    }
  }
  const finds = [];
  let skipped = 0;
  await pool([...pages.values()].slice(0, 14), 4, async item => {
    if (stop()) return;
    try {
      const data = await ai.extract({ name: item.title, text: item.text, url: item.url, today: wibNow(now).slice(0, 10) });
      // A list article or an old event has no single future deadline.
      if (!data?.name || !data.deadline?.date || data.deadline.date < wibNow(now).slice(0, 10) || data.mode === "offline") return;
      finds.push({ source: "search", url: item.url, facts: { ...data, url: item.url }, text: item.text });
    } catch (error) {
      if (error.code === "fatal") throw error;
      skipped++;
    }
  });
  return { finds, skipped };
}

export async function begin(store, { by, cooldown = 0, now = Date.now() }) {
  const run = { id: randomUUID(), by, status: "running", startedAt: new Date(now).toISOString() };
  const started = await store.mutate(state => {
    if (running(state, now)) return false;
    if (state.run?.status === "done" && now - Date.parse(state.run.finishedAt) < cooldown) return false;
    state.run = run;
  });
  return started ? run : null;
}

export async function scan({ store, run, ai, only, query, inTracker = () => false, fetcher, limit = 24, sites = adapters, wait = pause }) {
  const began = Date.now();
  const stop = () => Date.now() - began > budget;
  const at = new Date(began).toISOString();
  const read = reader(fetcher);
  const wanted = (query ? ["search"] : only?.length ? only : scanned);
  const status = {};
  const finds = [];
  const result = { found: 0, added: 0, updated: 0, pages: 0, analyzed: 0, aiError: "" };
  try {
    const before = await store.read(true);
    const ended = new Set(Object.keys(before.ended));
    await Promise.all(wanted.map(async id => {
      const start = Date.now();
      let timer;
      try {
        if (id === "search" && !ai) { status[id] = { status: "off", error: "Perlu API key DeepSeek." }; return; }
        const work = id === "search" ? discover(before, ai, query, began, stop) : sites[id](read, { pause: wait, ended });
        const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new SourceError("Sumber terlalu lama menjawab.", "timeout")), 100_000); });
        const { finds: list, skipped } = await Promise.race([work, late]);
        finds.push(...list);
        status[id] = { status: skipped ? "partial" : "ok", count: list.filter(find => !find.ended).length, skipped, okAt: at, error: skipped ? skipped + " entri tidak terbaca." : "" };
      } catch (error) {
        status[id] = { status: "failed", error: publicError(error), refused: error.code === "refused" };
        if (id === "search" && error.code === "fatal") result.aiError = error.message;
      } finally {
        clearTimeout(timer);
        if (status[id].status !== "off") status[id].ms = Date.now() - start;
        status[id].at = at;
      }
    }));
    // Higher ranked sites first, so an aggregator entry joins the platform entry.
    finds.sort((a, b) => sources[b.source].rank - sources[a.source].rank);
    result.found = finds.filter(find => !find.ended).length;
    const saved = await store.mutate(state => {
      if (state.run?.id !== run.id) return false;
      const count = merge(state, finds, at);
      for (const [id, value] of Object.entries(status)) state.sources[id] = { ...state.sources[id], ...value };
      state.run.step = "enrich";
      prune(state);
      return count;
    });
    // Another run took over after the lock expired.
    if (!saved) return null;
    Object.assign(result, saved);

    const state = await store.read();
    const queue = state.candidates.map(candidate => ({ candidate, row: present(candidate) }))
      .filter(({ candidate, row }) => candidate.review !== "dismissed" && ["good", "check"].includes(row.fit) && row.deadline.date > wibNow().slice(0, 10) && !inTracker(row))
      .sort((a, b) => Number(b.candidate.review === "saved") - Number(a.candidate.review === "saved") || b.row.score - a.row.score)
      .map(({ candidate }) => candidate);
    const patches = [];
    let engine = result.aiError ? null : ai;
    let pages = 0;
    let readings = 0;
    await pool(query ? [] : queue, 4, async candidate => {
      const page = pages < 20 && pageDue(candidate, present(candidate), began);
      // A new page or search result can supply the text that is still missing.
      const analysis = engine && readings < limit && (page || searchDue(candidate, began) || needsAnalysis(candidate, engine));
      if (stop() || (!analysis && !page)) return;
      if (page) pages++;
      if (analysis) readings++;
      try {
        const patch = await enrich(candidate, { read, ai: analysis ? engine : null, now: began });
        patches.push(patch);
        if (patch.finds.page) result.pages++;
        if (patch.ai) result.analyzed++;
        else if (analysis) readings--;
      } catch (error) {
        if (error.code === "fatal") engine = null;
        result.aiError ||= publicError(error);
      }
    });
    await store.mutate(draft => {
      for (const patch of patches) applyPatch(draft, patch);
      finish(draft, run, { status: "done", ...result, usage: ai?.usage });
    });
    return result;
  } catch (error) {
    await store.mutate(draft => finish(draft, run, { status: "failed", ...result, error: publicError(error) })).catch(() => {});
    throw error;
  }
}
function finish(state, run, data) {
  if (state.run?.id !== run.id) return;
  const { step, ...rest } = state.run;
  state.run = { ...rest, ...data, finishedAt: new Date().toISOString() };
  state.history.unshift(state.run);
}
