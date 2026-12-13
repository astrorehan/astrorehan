import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createStore, header, cells } from "../src/tracker/store.mjs";
import { sheetsStore } from "../src/tracker/sheets.mjs";

const url = "https://script.google.com/macros/s/test/exec";

// Execute the same Apps Script the owner installs, with in-memory Google services.
function setup() {
  const properties = {};
  const logs = [];
  const table = [];
  const nonce = new Map();
  const owner = { getEmail: () => "demo@example.org" };
  const file = {
    getOwner: () => owner,
    getSharingAccess: () => "PRIVATE",
    getViewers: () => [],
    getEditors: () => [owner],
  };
  const sheet = {
    setFrozenRows() {}, setFrozenColumns() {}, setColumnWidth() {}, setColumnWidths() {},
    getDataRange: () => ({getDisplayValues: () => structuredClone(table)}),
    getRange(row, column, count, width) {
      assert.deepEqual([column,count,width],[1,1,header.length]);
      return {
        setValues([values]) { table[row-1] = Array.from(values); return this; },
        setFontWeight() { return this; },
        setBackground() { return this; },
        setFontColor() { return this; },
        setNumberFormat(format) { assert.equal(format,"@"); return this; },
        setRichTextValues([values]) { table[row-1] = Array.from(values,v => v.text); },
      };
    },
    deleteRow(row) { table.splice(row-1,1); },
  };
  const book = {
    getId: () => "test-book",
    getSheetByName(name) { assert.equal(name,"Tracker"); return table.length ? sheet : null; },
    insertSheet(name) { assert.equal(name,"Tracker"); return sheet; },
  };
  const context = {
    console: { log: (...args) => logs.push(args.join(" ")) },
    DriveApp: { getFileById: () => file, Access:{PRIVATE:"PRIVATE"} },
    Session: {getEffectiveUser: () => owner},
    PropertiesService: { getScriptProperties: () => ({
      setProperties: values => Object.assign(properties,values),
      setProperty: (k,v) => { properties[k] = v; },
      getProperty: key => properties[key],
      deleteProperty: key => { delete properties[key]; },
      getProperties: () => ({...properties}),
    }) },
    Utilities: {
      Charset: {UTF_8:"utf8"},
      getUuid: randomUUID,
      computeHmacSha256Signature: (message,key) => createHmac("sha256",key).update(message).digest(),
      base64Encode: bytes => bytes.toString("base64"),
    },
    ContentService: { MimeType:{JSON:"json"}, createTextOutput: str => ({setMimeType: () => str}) },
    CacheService: { getScriptCache: () => ({get: k => nonce.get(k),put: (k,v) => nonce.set(k,v)}) },
    LockService: { getScriptLock: () => ({ waitLock() {},releaseLock() {} }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => book,
      openById(id) { assert.equal(id, book.getId()); return book; },
      newRichTextValue: () => ({setText: text => ({build: () => ({text})})}),
      flush() {},
    },
  };
  runInNewContext(readFileSync(new URL("../scripts/Tracker.gs",import.meta.url),"utf8"), context);
  context.pasangTracker();
  let lastBody;
  const post = contents => JSON.parse(context.doPost({postData:{contents}}));
  async function send(endpoint,{body}) {
    assert.equal(endpoint,url);
    lastBody = body;
    return Response.json(post(body));
  }
  const connect = (key = properties.SECRET) => createStore(sheetsStore(url,key,send));
  return { table, properties, file, connect, replay: () => post(lastBody), install: context.pasangTracker, logs };
}

test("installation finishes without a dialog and keeps the existing secret private on retry", () => {
  const { properties, install, logs } = setup();
  const key = properties.SECRET;
  assert.ok(key.length >= 32);
  assert.equal(properties.BOOK,"test-book");
  install();
  assert.equal(properties.SECRET,key);
  assert.match(logs.at(-1),/Pemasangan selesai/);
  assert.ok(!logs.join("\n").includes(key));
});

test("Sheets stores literal text and rejects stale app or agent edits after direct sheet changes", async () => {
  const {table,connect} = setup();
  const store = connect();
  assert.deepEqual(await store.list(),[]);
  const row = await store.save({name:"Lomba",deadline:"2026-12-31",notes:"=1+1",rules:"A\nB"}, "mcp");
  assert.deepEqual(table,[header,cells(row)]);
  assert.deepEqual(await store.list(),[row]);
  const edited = await store.change({...row,changes:{status:"sent"}},"owner");
  assert.equal(edited.status,"sent");
  assert.equal(await store.change({...row,changes:{status:"active"}},"mcp"),null);
  table[1][header.indexOf("Aturan")] = "Aturan baru";
  assert.equal(await store.write(cells(edited),cells(row)),false);
  assert.equal(await store.remove(edited),0);
  const [current] = await store.list();
  assert.notEqual(current.version,edited.version);
  assert.equal(current.rules,"Aturan baru");
  assert.equal(await store.remove(current),1);
  assert.deepEqual(table,[header]);
});
test("Sheets checks signatures, rejects replay, checks access and keeps sessions out of the workbook", async () => {
  const {table,connect,properties,file,replay} = setup();
  const store = connect();
  await assert.rejects(connect(randomUUID()).list());
  assert.equal(table.length,0);
  await store.list();
  assert.deepEqual(replay(),{ok:false});
  const digest = "a".repeat(64);
  await store.signIn(digest,Date.now()+60000);
  assert.equal(await store.valid(digest),true);
  assert.ok(!JSON.stringify(table).includes(digest));
  assert.ok(!JSON.stringify(table).includes(properties.SECRET));
  await store.signOut(digest);
  assert.equal(await store.valid(digest),false);
  file.getSharingAccess = () => "ANYONE_WITH_LINK";
  await assert.rejects(store.list());
  await assert.rejects(store.save({name:"Demo",deadline:"2026-12-13"},"mcp"));
  file.getSharingAccess = () => "PRIVATE";
  file.getViewers = () => [{}];
  await assert.rejects(store.list());
  assert.deepEqual(table,[header]);
  assert.throws(() => sheetsStore("https://example.org/exec",properties.SECRET));
  assert.throws(() => sheetsStore(url,"short"));
});
