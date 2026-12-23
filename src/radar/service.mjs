import { z } from "zod";
import { statuses, wibNow } from "../tracker/fields.mjs";
import { create } from "../tracker/schema.mjs";
import { filterRows, fits, reviews, scanned, sources } from "./fields.mjs";
import { clean, comparable, facts, linkKey, match, present, trackerItem, trackerRow } from "./model.mjs";
import { buildDraft } from "./draft.mjs";
import { reader } from "./net.mjs";
import { applyPatch, begin, enrich, locate, newCandidate, running, scan } from "./scan.mjs";
import { officialPage } from "./sources.mjs";

export class RadarError extends Error {
  constructor(message, status = 400, data = {}) { super(message); this.name = "RadarError"; this.status = status; this.data = data; }
}
const flag = z.boolean().optional();
const date = z.iso.date();
const id = z.uuid();

const draftFields = z.strictObject({
  url: z.url({ protocol: /^https?$/ }).max(2048).optional().describe("Halaman lomba, atau post X"),
  text: z.string().trim().max(12_000).optional().describe("Isi pengumuman, jika halaman tidak bisa dibaca otomatis"),
  image: z.string().max(3_000_000).refine(value => /^data:image\/(jpeg|png|webp);base64,/.test(value.slice(0, 40))).optional(),
  ideas: z.boolean().default(false).describe("Sertakan ide proyek"),
  idea: z.string().trim().max(2000).optional().describe("Ide milik pengguna untuk dikembangkan. Kosongkan untuk mendapat tiga usulan."),
});
const filled = [value => value.url || value.text || value.image, "Isi url atau text."];
// Agents send text. Only the web form sends a screenshot.
export const agentDraft = draftFields.omit({ image: true }).refine(...filled);

export const shapes = {
  draft: draftFields.refine(...filled),
  search: z.strictObject({
    query: z.string().trim().max(200).optional().describe("Kata dalam nama, penyelenggara, ringkasan, hadiah, atau sumber"),
    view: z.enum(["open", "all", "added", ...Object.keys(reviews)]).default("open").describe("open: yang masih bisa diputuskan"),
    fit: z.enum(Object.keys(fits)).optional(), source: z.enum(Object.keys(sources)).optional(),
    online: flag, solo: flag.describe("Hanya yang pasti boleh sendiri"), indonesia: flag.describe("Hanya yang pasti terbuka untuk Indonesia"), cash: flag,
    deadlineAfter: date.optional(), deadlineBefore: date.optional(),
    sort: z.enum(["score", "deadline", "newest"]).default("score"),
    limit: z.number().int().min(1).max(100).default(20), offset: z.number().int().min(0).default(0),
  }),
  get: z.strictObject({ id }),
  submit: facts.extend({
    id: id.optional().describe("Isi untuk melengkapi kandidat yang sudah ada"),
    note: z.string().trim().max(2000).optional(), read: z.boolean().default(true).describe("Baca halaman tautan jika situs mengizinkan"),
  }).refine(value => value.id || value.url || value.name, "Isi url, name, atau id."),
  review: z.strictObject({ id, review: z.enum(Object.keys(reviews)).optional(), note: z.string().trim().max(2000).optional() })
    .refine(value => value.review || value.note !== undefined, "Isi review atau note."),
  add: z.strictObject({
    id, project: z.string().trim().max(240).optional(), status: z.enum(Object.keys(statuses)).default("option"),
    deadline: date.optional().describe("Wajib jika Radar belum tahu tenggatnya"), time: create.shape.time,
    force: z.boolean().default(false).describe("Tetap tambah walau ada lomba yang mirip. Tidak berlaku untuk lomba yang sama."),
  }),
  analyze: z.strictObject({ id }),
  scan: z.strictObject({
    sources: z.array(z.enum(scanned)).max(scanned.length).optional(),
    query: z.string().trim().min(3).max(300).optional().describe("Cari lomba di web dengan kata ini. Perlu API key DeepSeek."),
  }),
  status: z.strictObject({}),
};

const brief = row => ({
  id: row.id, name: row.name, organizer: row.organizer, summary: row.summary.slice(0, 260), url: row.url,
  fit: row.fit, score: row.score, mode: row.mode, solo: row.solo, indonesia: row.indonesia, prize: row.prize, inviteOnly: row.inviteOnly,
  registrationEnd: row.registrationEnd, buildStart: row.buildStart, deadline: row.deadline, effort: row.effort,
  sources: row.sources, checkedAt: row.checkedAt, firstSeen: row.firstSeen, analysis: row.analysis,
  review: row.review, note: row.note, tracker: row.tracker,
});

// `tracker` has rows(fresh) and save(data, source). `background` keeps a scan alive after the response.
export function createRadar({ store, tracker, ai = () => null, background = promise => promise, fetcher, sites, cooldown = 10 * 60_000, wait }) {
  function attach(row, items) {
    const item = comparable(row);
    const linked = items.find(entry => entry.row.id === row.trackerId);
    const same = linked ?? items.find(entry => match(item, entry.item) === "same");
    const near = same ?? items.find(entry => match(item, entry.item) === "similar");
    const { trackerId, ...rest } = row;
    return { ...rest, tracker: same ? { id: same.row.id, name: same.row.name, status: same.row.status } : null,
      similar: !same && near ? { id: near.row.id, name: near.row.name, deadline: near.row.deadline } : null };
  }
  const trackerItems = async fresh => (await tracker.rows(fresh)).map(row => ({ row, item: trackerItem(row) }));
  const view = candidate => ({ ...present(candidate), trackerId: candidate.trackerId });
  const require = (state, key) => state.candidates.find(item => item.id === key) ?? (() => { throw new RadarError("Kandidat tidak ditemukan.", 404); })();

  function overview(state, count) {
    const engine = ai();
    return {
      sources: Object.fromEntries(scanned.map(key => [key, { label: sources[key].label, home: sources[key].home, ...state.sources[key] }])),
      run: state.run && running(state) ? state.run : state.run?.status === "running" ? { ...state.run, status: "failed", error: "Pemindaian terhenti sebelum selesai." } : state.run,
      ai: engine ? { ready: true, model: engine.model } : { ready: false }, count, now: wibNow(),
    };
  }
  async function rows(state) {
    let items = [];
    let warning = "";
    // The Radar stays readable when the spreadsheet is down.
    try { items = await trackerItems(false); } catch { warning = "Tracker tidak terbaca, jadi tanda duplikat belum lengkap."; }
    return { list: state.candidates.map(candidate => attach(view(candidate), items)), warning };
  }
  async function detail(key) {
    const state = await store.read();
    const candidate = require(state, key);
    const row = attach(view(candidate), await trackerItems(false).catch(() => []));
    const excerpt = Object.values(candidate.finds).filter(find => find.text).map(find => ({ source: find.source, url: find.url, text: find.text.slice(0, 5000) }));
    return { ...row, excerpts: excerpt };
  }

  async function complete(key, force) {
    const candidate = require(await store.read(true), key);
    const patch = await enrich(candidate, { read: reader(fetcher), ai: ai(), force });
    await store.mutate(state => applyPatch(state, patch));
    return patch;
  }

  const actions = {
    async search(filter) {
      const state = await store.read();
      const { list, warning } = await rows(state);
      const found = filterRows(list, filter);
      return { total: found.length, offset: filter.offset, rows: found.slice(filter.offset, filter.offset + filter.limit).map(brief), warning, ...overview(state, list.length) };
    },
    get: ({ id: key }) => detail(key),
    async status() {
      const state = await store.read(true);
      return { ...overview(state, state.candidates.length), history: state.history.slice(0, 5) };
    },
    async submit({ id: key, note, read, ...data }, by) {
      const at = new Date().toISOString();
      const item = { name: data.name ?? "", deadline: data.deadline?.date ?? "", links: [data.url, data.rulesUrl].filter(Boolean) };
      let candidateId;
      let created = false;
      await store.mutate(state => {
        let candidate = key ? require(state, key) : locate(state.candidates, item);
        created = !candidate;
        if (!candidate) {
          candidate = newCandidate(at);
          state.candidates.push(candidate);
        }
        candidateId = candidate.id;
        // A bare link still needs a readable name. The page title replaces it later.
        const fallback = created && !data.name ? { name: clean(decodeURIComponent(linkKey(data.url) || new URL(data.url).hostname).replace(/[/?=._-]+/g, " "), 200) } : {};
        candidate.manual = { facts: facts.parse({ ...candidate.manual?.facts, ...fallback, ...data }), by, at };
        if (note !== undefined) candidate.note = clean(note, 2000);
        if (candidate.review === "dismissed") candidate.review = "new";
      });
      let message = "";
      if (read && data.url && created) {
        try {
          const { title, ...page } = await officialPage(reader(fetcher), data.url);
          await store.mutate(state => {
            const candidate = require(state, candidateId);
            candidate.finds.page = { ...page, at };
            if (!data.name && title) candidate.manual.facts.name = title;
          });
          if (ai()) await complete(candidateId, false);
        } catch (error) {
          message = "Halaman tidak bisa dibaca otomatis: " + (error.name === "SourceError" ? error.message : "coba lagi nanti.") + " Lengkapi data dari halaman resmi.";
        }
      }
      return { created, message, candidate: await detail(candidateId) };
    },
    async review({ id: key, review, note }) {
      await store.mutate(state => {
        const candidate = require(state, key);
        if (review) candidate.review = review;
        if (note !== undefined) candidate.note = clean(note, 2000);
      });
      return detail(key);
    },
    async analyze({ id: key }) {
      const patch = await complete(key, true);
      return { message: patch.errors.map(error => error.text).join(" "), analyzed: !!patch.ai, candidate: await detail(key) };
    },
    async add({ id: key, force, ...extra }, by) {
      const claim = Date.now();
      // The claim stops two requests from adding the same candidate together.
      const claimed = await store.mutate(state => {
        const candidate = require(state, key);
        if (candidate.claim && claim - candidate.claim < 60_000) return false;
        candidate.claim = claim;
      });
      if (!claimed) throw new RadarError("Kandidat ini sedang ditambahkan. Coba lagi sebentar.", 409);
      let trackerId;
      try {
        const candidate = require(await store.read(), key);
        const row = attach(view(candidate), await trackerItems(true));
        trackerId = row.tracker?.id;
        if (row.tracker) return { created: false, message: "Sudah ada di tracker.", tracker: row.tracker };
        if (row.similar && !force) throw new RadarError("Ada lomba yang mirip di tracker: " + row.similar.name + " (" + row.similar.deadline + ").", 409, { similar: row.similar });
        const values = trackerRow(row, extra);
        if (!values.deadline) throw new RadarError("Tenggat belum diketahui. Isi tanggal tenggat dahulu.", 422);
        const saved = await tracker.save(create.parse(values), by);
        trackerId = saved.id;
        return { created: true, tracker: { id: saved.id, name: saved.name, status: saved.status }, row: saved };
      } finally {
        await store.mutate(state => {
          const candidate = state.candidates.find(item => item.id === key);
          if (!candidate) return false;
          delete candidate.claim;
          if (trackerId) candidate.trackerId = trackerId;
        });
      }
    },
    async scan({ sources: only, query }, by) {
      const engine = ai();
      if (query && !engine) throw new RadarError("Pencarian web perlu API key DeepSeek di server.", 422);
      const run = await begin(store, { by, cooldown: query || only?.length ? 0 : by === "cron" ? 60 * 60_000 : cooldown });
      if (!run) {
        const state = await store.read();
        return { started: false, message: running(state) ? "Pemindaian lain masih berjalan." : "Pemindaian terakhir baru selesai. Coba lagi beberapa menit lagi.", run: state.run };
      }
      const items = await trackerItems(false).catch(() => []);
      const inTracker = row => items.some(entry => match(comparable(row), entry.item) === "same");
      const work = scan({ store, run, ai: engine, only, query, inTracker, fetcher, sites, wait });
      if (by === "cron") return { started: true, run, result: await work };
      background(work.catch(() => {}));
      return { started: true, message: "Pemindaian berjalan di server. Baca hasilnya dengan status.", run };
    },
  };

  actions.draft = async input => {
    const engine = ai();
    if (input.image && !engine) throw new RadarError("Membaca gambar perlu API key DeepSeek di server.", 422);
    let built;
    // Reading a link must still work when the Radar data is not available.
    try { built = await buildDraft(input, { ai: engine, fetcher, candidates: (await store.read().catch(() => ({ candidates: [] }))).candidates }); }
    catch (error) {
      if (error.name === "SourceError") throw new RadarError(error.message, 502);
      throw error;
    }
    const { tracker: same, similar, ...row } = attach({ ...built.row, trackerId: undefined }, await trackerItems(false).catch(() => []));
    return {
      draft: { ...trackerRow(row, { project: built.ideas.length === 1 ? built.ideas[0].title : "" }), ...(built.empty && { rules: "", notes: "" }) }, recognized: !built.empty, ideas: built.ideas, messages: built.messages,
      uncertain: built.empty ? [] : row.uncertain, evidence: row.evidence, fit: row.fit, reasons: built.empty ? [] : row.reasons, shortLinks: built.short, tracker: same, similar,
    };
  };

  return async function act(action, data = {}, by = "owner") {
    if (!Object.hasOwn(shapes, action)) throw new RadarError("Tindakan tidak dikenal.", 400);
    return actions[action](shapes[action].parse(data), by);
  };
}

export function failure(error) {
  if (error.name === "RadarError") return { status: error.status, body: { error: error.message, ...error.data } };
  if (error.name === "ZodError") return { status: 400, body: { error: "Periksa isian " + (error.issues[0].path.join(".") || "data") + "." } };
  return { status: 503, body: { error: "Radar tidak tersedia. Coba lagi nanti." } };
}
