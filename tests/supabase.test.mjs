import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/tracker/store.mjs";
import { supabase, supabaseStore } from "../src/tracker/supabase.mjs";
import { empty, radarStore, supabaseBackend } from "../src/radar/store.mjs";

const url = "https://test.supabase.co";
const secret = "s".repeat(32);

// The same rules as the SQL functions, in memory.
function setup() {
  const rows = new Map();
  let radar = null;
  const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  const functions = {
    tracker_list: () => [...rows.values()],
    tracker_write({ p_before: before, p_after: after }) {
      if (before ? !rows.has(before.id) || !same(rows.get(before.id), before) : rows.has(after.id)) return false;
      if (after) rows.set(after.id, after); else rows.delete(before.id);
      return true;
    },
    tracker_pin: ({ p_action: action, p_hash: hash, p_client: client }) => [action, hash, client].join("|"),
    radar_read: () => radar,
    radar_write({ p_revision: revision, p_state: state }) {
      if ((radar?.revision ?? 0) !== revision) return null;
      radar = { revision: revision + 1, state };
      return radar.revision;
    },
  };
  const send = async (target, options) => {
    assert.equal(options.headers.apikey, "public");
    assert.ok(!target.includes(secret) && !JSON.stringify(options.headers).includes(secret));
    const { p_key: key, ...fields } = JSON.parse(options.body);
    if (key !== secret) return new Response("{}", { status: 403 });
    return Response.json(functions[target.split("/").at(-1)](fields));
  };
  return { call: supabase(url, "public", secret, send), send, rows };
}

test("Supabase keeps rows, versions and manual edits", async () => {
  const { call, send, rows } = setup();
  const store = createStore(supabaseStore(call));
  assert.equal(store.kind, "supabase");
  const row = await store.save({ name: "Lomba", deadline: "2026-12-30", status: "active" }, "owner");
  assert.equal(rows.get(row.id).status, "active");
  assert.deepEqual(await store.list(), [row]);
  const next = await store.change({ id: row.id, version: row.version, changes: { notes: "Baru" } }, "mcp");
  assert.equal(next.updatedBy, "mcp");
  assert.equal(await store.change({ id: row.id, version: row.version, changes: { notes: "Lama" } }, "mcp"), null);
  rows.get(row.id).notes = "Diubah di Supabase";
  assert.equal(await store.change({ id: row.id, version: next.version, changes: { time: "10:00" } }, "owner", [next]), null);
  const [edited] = await store.list();
  assert.equal(await store.remove(edited), 1);
  assert.deepEqual(await store.list(), []);
  assert.equal(await store.pin("has"), "has||");
  assert.equal(await store.pin("check", "a", "b"), "check|a|b");
  await assert.rejects(supabaseStore(supabase(url, "public", "x".repeat(32), send)).list(), /HTTP 403/);
  assert.throws(() => supabase("https://example.org", "public", secret));
  assert.throws(() => supabase(url, "public", "short"));
});

test("Radar on Supabase repeats work after another writer", async () => {
  const { call } = setup();
  const [a, b] = [radarStore(supabaseBackend(call)), radarStore(supabaseBackend(call))];
  assert.deepEqual(await a.read(), empty());
  await Promise.all([a, b].map((store, i) => store.mutate(async draft => {
    await new Promise(resolve => setTimeout(resolve, 5));
    draft.candidates.push({ id: String(i) });
  })));
  assert.deepEqual((await a.read(true)).candidates.map(item => item.id).sort(), ["0", "1"]);
});
