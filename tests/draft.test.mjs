import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shift, wibNow } from "../src/tracker/fields.mjs";
import { create } from "../src/tracker/schema.mjs";
import { pinProblem } from "../src/tracker/pin.mjs";
import { localSessions } from "../src/tracker/sessions.mjs";
import { deepseek } from "../src/radar/deepseek.mjs";
import { eventLink } from "../src/radar/draft.mjs";
import { createRadar } from "../src/radar/service.mjs";
import { postLink } from "../src/radar/sources.mjs";
import { memoryBackend, radarStore } from "../src/radar/store.mjs";

const due = shift(wibNow().slice(0, 10), 30);
const rules = "Orbit Jam is an online hackathon. Submissions close on " + due + " at 17:00 UTC. Solo participants are welcome. Prizes: $2,000 in cash. Official page: https://orbit.example/jam";
const reading = {
  isCompetition: true, officialUrl: "https://orbit.example/jam", name: "Orbit Jam", organizer: "unknown", summary: "Buat aplikasi orbit.", mode: "online",
  solo: { value: "yes", quote: "Solo participants are welcome", note: "Boleh sendiri." }, deadline: { date: due, time: "17:00", offset: "+00:00", quote: "Submissions close on " + due + " at 17:00 UTC" },
  prize: { text: "$2,000", cash: "$2,000", credit: "", quote: "$2,000 in cash" }, requirements: ["Kirim video"],
};
const idea = title => ({ title, pitch: "Peta orbit untuk siswa.", fit: "Sesuai tema.", steps: ["Buat peta"], risk: "Data terbatas." });
const image = "data:image/jpeg;base64,/9j/AAAA";

// `sites` maps a link to an HTTP status or a text. Anything else fails, so a test notices each extra request.
function setup({ sites = {}, rows = [], results = [], key = true } = {}) {
  const seen = [];
  const bodies = [];
  const send = async (url, options) => {
    if (url.endsWith("/search")) return Response.json({ results });
    const body = JSON.parse(options.body);
    bodies.push(body);
    const [system, user] = body.messages.map(message => message.content);
    const content = Array.isArray(user) ? rules : system.startsWith("You help one developer")
      ? JSON.stringify({ ideas: ["Satu", "Dua", "Tiga"].map(idea) }) : JSON.stringify(user.includes("Orbit Jam is") ? reading : { isCompetition: false });
    return Response.json({ choices: [{ message: { content } }] });
  };
  const store = radarStore(memoryBackend());
  const act = createRadar({
    store, tracker: { rows: async () => rows, save: () => assert.fail("a draft must not save") }, ai: () => key ? deepseek("kunci-uji", { send }) : null,
    fetcher: async url => {
      seen.push(url);
      if (url.endsWith("/robots.txt")) return { status: 404, headers: {}, text: "" };
      const found = sites[url] ?? sites[new URL(url).origin + new URL(url).pathname];
      assert.ok(found !== undefined, "unexpected request " + url);
      return typeof found === "number" ? { status: found, headers: {}, text: "" } : { status: 200, headers: {}, text: found, url };
    },
  });
  return { draft: (data, by) => act("draft", data, by), seen, bodies, store };
}
const html = "<title>Orbit Jam</title><p>" + rules + "</p>";

test("a page link becomes a complete tracker draft and saves nothing", async () => {
  const { draft, store } = setup({ sites: { "https://orbit.example/jam": html } });
  const result = await draft({ url: "https://orbit.example/jam" });
  const next = shift(due, 1);
  assert.equal(result.recognized, true);
  assert.equal(result.draft.name, "Orbit Jam");
  assert.equal(result.draft.organizer, "", "the word unknown is not a name");
  assert.deepEqual([result.draft.deadline, result.draft.time], [next, "00:00"]);
  assert.equal(result.draft.url, "https://orbit.example/jam");
  assert.match(result.draft.rules, /bisa sendiri/);
  assert.match(result.draft.notes, /\$2,000/);
  assert.deepEqual(result.ideas, []);
  assert.equal(create.safeParse(result.draft).success, true);
  assert.equal((await store.read(true)).candidates.length, 0);
});

test("an X post leads to the official page, and short links stay closed", async () => {
  const post = text => JSON.stringify({ author_name: "Orbit", html: "<blockquote><p lang=\"en\">" + text + "</p>&mdash; Orbit</blockquote>" });
  const sites = { "https://publish.x.com/oembed": post(rules), "https://orbit.example/jam": html };
  const { draft, seen } = setup({ sites });
  const result = await draft({ url: "https://twitter.com/orbit/status/123?s=20" });
  assert.equal(result.draft.url, "https://orbit.example/jam");
  assert.match(result.draft.notes, /https:\/\/x\.com\/orbit\/status\/123/);
  assert.ok(seen[0].includes(encodeURIComponent("https://x.com/orbit/status/123")));

  const closed = setup({ sites: { "https://publish.x.com/oembed": post("Selamat pagi https://t.co/abc123") } });
  const thin = await closed.draft({ url: "https://x.com/orbit/status/124" });
  assert.equal(thin.recognized, false);
  assert.equal(thin.draft.notes, "");
  assert.deepEqual(thin.shortLinks, ["https://t.co/abc123"]);
  assert.ok(!closed.seen.some(url => url.includes("t.co/")));

  const gone = await setup({ sites: { "https://publish.x.com/oembed": 404 } }).draft({ url: "https://x.com/orbit/status/125" });
  assert.ok(gone.messages.some(text => text.includes("akunnya terkunci")));
});

test("a refusing site is not opened, and pasted text or a screenshot fills the draft", async () => {
  const { draft, seen } = setup();
  const result = await draft({ url: "https://orbit-jam.devpost.com/", text: rules.replace(/ Official.*/, "") });
  assert.equal(result.draft.name, "Orbit Jam");
  assert.equal(result.draft.url, "https://orbit-jam.devpost.com/");
  assert.ok(result.messages.some(text => text.includes("menolak akses otomatis")));
  assert.deepEqual(seen, []);

  const shot = setup({ sites: { "https://orbit.example/jam": html } });
  const read = await shot.draft({ image });
  assert.equal(read.draft.name, "Orbit Jam");
  assert.equal(shot.bodies[0].messages[1].content[0].image_url.url, image);
  await assert.rejects(setup({ key: false }).draft({ image }), { status: 422 });
  await assert.rejects(setup().draft({ image: "data:image/svg+xml;base64,AAAA" }));
  await assert.rejects(setup().draft({ ideas: true }));
  await assert.rejects(setup().draft({ url: "javascript:alert(1)" }));
});

test("a draft offers three ideas, or develops the owner's idea", async () => {
  const sites = { "https://orbit.example/jam": html };
  const { draft } = setup({ sites });
  const many = await draft({ url: "https://orbit.example/jam", ideas: true });
  assert.equal(many.ideas.length, 3);
  assert.equal(many.draft.project, "");
  const own = setup({ sites });
  const one = await own.draft({ url: "https://orbit.example/jam", ideas: true, idea: "Peta satelit" });
  assert.equal(one.ideas.length, 1);
  assert.equal(one.draft.project, "Satu");
  assert.ok(own.bodies.at(-1).messages[1].content.includes("Peta satelit"));
});

test("a draft warns about a tracker row, and works without a key", async () => {
  const row = { id: "t", name: "Orbit Jam", deadline: shift(due, 1), url: "https://orbit.example/jam", rulesUrl: "", submitUrl: "", notes: "", rules: "", status: "active" };
  const sites = { "https://orbit.example/jam": html };
  assert.equal((await setup({ sites, rows: [row] }).draft({ url: row.url })).tracker.id, "t");
  const plain = await setup({ sites, key: false }).draft({ url: row.url });
  assert.equal(plain.draft.name, "Orbit Jam");
  assert.ok(plain.messages.some(text => text.includes("API key DeepSeek belum aktif")));
});

test("a draft uses a Radar candidate only when the link is the same", async () => {
  const { draft, store } = setup({ sites: { "https://orbit.example/jam": html } });
  const candidate = (id, name, url) => ({ id, created: "2026-12-01T00:00:00.000Z", finds: { devgrants: { source: "devgrants", url, at: "2026-12-01T00:00:00.000Z", text: "", facts: { name, url, announcement: { date: shift(due, 9), time: "", note: "" } } } }, ai: null, manual: null, review: "new", note: "" });
  await store.mutate(state => { state.candidates.push(candidate("00000000-0000-4000-8000-000000000001", "Lomba Lain", "https://lain.example/a")); });
  const other = await draft({ url: "https://orbit.example/jam" });
  assert.equal(other.draft.name, "Orbit Jam");
  assert.equal(other.draft.announcement, "");
  assert.ok(!other.draft.notes.includes("lain.example"));
  await store.mutate(state => { state.candidates.push(candidate("00000000-0000-4000-8000-000000000002", "Orbit Jam Resmi", "https://orbit.example/jam?utm_source=x")); });
  const same = await draft({ url: "https://orbit.example/jam" });
  assert.equal(same.draft.announcement, shift(due, 9));
});

test("post links and event links are recognized", () => {
  assert.equal(postLink("https://mobile.twitter.com/a_b/status/99/photo/1"), "https://x.com/a_b/status/99");
  assert.equal(postLink("https://x.com/i/web/status/99"), "https://x.com/i/status/99");
  for (const url of ["https://x.com/a_b", "https://notx.com/a/status/9", "https://x.com.evil.example/a/status/9", "x"]) assert.equal(postLink(url), "", url);
  assert.equal(eventLink("Info di https://t.co/abc dan orbit.example/jam."), "https://orbit.example/jam");
  assert.equal(eventLink("Ikuti https://x.com/a dan email a@orbit.example/x"), "");
});

test("the PIN rejects weak numbers and locks after five wrong tries", async t => {
  for (const pin of ["12345", "1234567890123", "111111", "123456", "987654", "890123", "121212", "123123", "12ab56", "", undefined]) assert.ok(pinProblem(pin), String(pin));
  for (const pin of ["739164", "201984", "4829105"]) assert.equal(pinProblem(pin), "", pin);

  const directory = mkdtempSync(join(tmpdir(), "tracker-pin-"));
  const db = localSessions(directory);
  t.after(() => { db.close(); rmSync(directory, { recursive: true }); });
  assert.equal(await db.pin("has"), "none");
  assert.equal(await db.pin("check", "a", "x"), "none");
  await db.pin("set", "a");
  assert.equal(await db.pin("has"), "ok");
  for (let i = 0; i < 4; i++) assert.equal(await db.pin("check", "b", "x"), "wrong");
  assert.equal(await db.pin("check", "a", "x"), "ok", "a correct PIN clears earlier mistakes");
  for (let i = 0; i < 5; i++) assert.equal(await db.pin("check", "b", "x"), "wrong");
  assert.equal(await db.pin("check", "a", "x"), "locked");
  assert.equal(await db.pin("check", "a", "y"), "ok", "another client is not locked");
  for (let i = 0; i < 25; i++) await db.pin("check", "b", "z" + i);
  assert.equal(await db.pin("check", "a", "y"), "locked", "the daily limit covers all clients");
  await db.pin("set", "c");
  assert.equal(await db.pin("check", "c", "x"), "ok");
  await db.pin("clear");
  assert.equal(await db.pin("has"), "none");
});
