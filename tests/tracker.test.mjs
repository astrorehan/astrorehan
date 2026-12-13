import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { workbookStore } from "../src/tracker/local.mjs";
import { createStore } from "../src/tracker/store.mjs";
import { competition, defaults, create } from "../src/tracker/schema.mjs";
import { wibNow, shift, countdown } from "../src/tracker/fields.mjs";

const entry = { name: "Demo", start: "2026-12-12", deadline: "2026-12-14", time: "18:59" };

test("WIB and calendar boundaries are independent of the device time zone", () => {
  assert.equal(wibNow(Date.parse("2026-12-31T17:01:00Z")), "2027-01-01T00:01");
  assert.equal(shift("2028-03-01", -1), "2028-02-29");
  const item = { ...entry, status: "active" };
  assert.equal(countdown(item, "2026-12-12T22:00"), "2 hari lagi");
  assert.equal(countdown(item, "2026-12-14T18:50"), "9 menit lagi");
  assert.equal(countdown(item, "2026-12-14T18:59"), "Tenggat lewat");
  assert.equal(countdown({ ...item, time: "" }, "2026-12-14T18:50"), "Hari ini · jam belum pasti");
  assert.equal(countdown({ ...item, status: "sent" }, "2026-12-15T12:00"), "Terkirim");
});
test("validate dates, time, links and known fields", () => {
  assert.ok(create.safeParse(entry).success);
  for (const input of [{ time:"24:00" },{ deadline:"2026-02-30" },{ url:"javascript:alert(1)" },{ status:"no" },{ id:"1" },{name:" "}]) {
    assert.equal(create.safeParse({ ...entry, ...input }).success, false);
  }
  assert.equal(competition.safeParse({ ...defaults, ...entry, start:"2027-02-01" }).success, false);
});
test("persist entries, prevent stale edits and revoke sessions", async t => {
  const directory = mkdtempSync(join(tmpdir(),"tracker-test-"));
  let store = createStore(await workbookStore(directory));
  t.after(async () => { await store.close(); rmSync(directory, {recursive:true}); });
  const first = await store.save(entry, "owner");
  await store.close();
  store = createStore(await workbookStore(directory));
  assert.deepEqual(await store.list(), [first]);
  const ref = { id:first.id, version:first.version };
  const second = await store.change({ ...ref, changes: { rules:"PDF" } }, "mcp");
  assert.equal(second.name, entry.name);
  assert.equal(second.updatedBy, "mcp");
  assert.equal(await store.change({ ...ref, changes:{ rules:"old" } }, "owner"), null);
  assert.equal(await store.remove(ref), 0);
  assert.equal(await store.remove(second), 1);
  await store.signIn("a", Date.now()-100);
  assert.equal(await store.valid("a"), false);
  await store.signIn("b",Date.now()+10000);
  assert.equal(await store.valid("b"), true);
  await store.signOut("b");
  assert.equal(await store.valid("b"), false);
});
test("CSV import preserves unknown dates and skips duplicates", async t => {
  const directory = mkdtempSync(join(tmpdir(),"tracker-csv-"));
  const path = join(directory,"sheet.csv");
  writeFileSync(path, "Lomba,Penyelenggara,Project,Lokasi folder,Status,Mulai,Deadline submit,Jam deadline (WIB),Selesai / pengumuman,Sisa hari ke deadline,Catatan\nDemo,Org,App,local,Sedang jalan,1 Okt 2026,14 Des 2026,Belum pasti,Belum diumumkan,2,Info");
  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ["scripts/import-tracker.mjs",path], { env:{ ...process.env, TRACKER_LOCAL_DIR:directory } });
  const store = createStore(await workbookStore(directory));
  t.after(async () => { await store.close(); rmSync(directory, {recursive:true}); });
  const rows = await store.list();
  assert.equal(rows.length,1);
  assert.equal(rows[0].deadline,entry.deadline);
  assert.equal(rows[0].time,"");
  assert.ok(rows[0].notes.includes("Belum diumumkan"));
});
test("two spreadsheet clients cannot overwrite each other with the same revision", async t => {
  const directory = mkdtempSync(join(tmpdir(),"tracker-race-"));
  const owner = createStore(await workbookStore(directory));
  const agent = createStore(await workbookStore(directory));
  t.after(() => { owner.close(); agent.close(); rmSync(directory, {recursive:true}); });
  const initial = await owner.save({...entry, notes:"=1+1",rules:"Satu\nDua"},"owner");
  assert.deepEqual(await agent.list(), [initial]);
  const attempts = await Promise.all([
    owner.change({...initial,changes:{organizer:"A"}},"owner"),
    agent.change({...initial,changes:{organizer:"B"}},"mcp"),
  ]);
  const successful = attempts.filter(Boolean);
  assert.equal(successful.length,1);
  assert.deepEqual(await owner.list(),successful);
  assert.deepEqual(await agent.list(),successful);
});
