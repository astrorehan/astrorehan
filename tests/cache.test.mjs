import test from "node:test";
import assert from "node:assert/strict";
import { withSnapshots } from "../src/tracker/cache.mjs";

test("snapshots coalesce concurrent loads and expire independently of single writes",async () => {
  let now = 0;
  let fetches = 0;
  const store = withSnapshots({
    kind:"sheets",
    list: async () => { fetches++; return [{id:"one"}]; },
    save: async data => data,
    remove: async () => 1,
  }, () => now);
  assert.equal(store.snapshot(),null);
  await Promise.all([store.list(),store.list()]);
  assert.equal(fetches,1);
  now = 8000;
  await store.save({id:"two"},"mcp");
  await store.remove({id:"one"});
  assert.deepEqual(store.snapshot(),{rows:[{id:"two"}],age:8000,kind:"sheets"});
  now = 3600001;
  assert.equal(store.snapshot(),null);
  await store.list();
  assert.equal(fetches,2);
});

test("a slow fetch cannot overwrite new data and a failed comparison invalidates the snapshot",async () => {
  let read;
  let conflict = false;
  const store = withSnapshots({
    list: () => new Promise(resolve => {read=resolve;}),
    change: async data => conflict ? null : data,
  });
  const initial = store.list();
  read([{id:"one",name:"old"}]);
  await initial;
  const update = store.list();
  const edited = {id:"one",name:"new"};
  await store.change(edited,"mcp");
  read([{id:"one",name:"old"}]);
  assert.deepEqual(await update,[edited]);
  assert.deepEqual(store.snapshot().rows,[edited]);
  conflict = true;
  assert.equal(await store.change(edited,"owner"),null);
  assert.equal(store.snapshot(),null);
});
