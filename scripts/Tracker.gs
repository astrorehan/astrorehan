// Pasang sebagai skrip terikat pada spreadsheet milik Anda.
// Jalankan pasangTracker sekali dari editor Google Apps Script.
function pasangTracker() {
  console.log("Membuka spreadsheet…");
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!book) throw new Error("Buka spreadsheet, lalu pilih Ekstensi → Apps Script.");
  console.log("Memeriksa izin spreadsheet…");
  checkPrivate_(book.getId());
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty("SECRET") || Utilities.getUuid() + Utilities.getUuid();
  props.setProperties({ BOOK: book.getId(), SECRET: secret });
  console.log("Pemasangan selesai. Buka Setelan project → Properti skrip untuk melihat BOOK dan SECRET.");
}

function checkPrivate_(id) {
  const file = DriveApp.getFileById(id);
  const owner = file.getOwner().getEmail();
  if (owner !== Session.getEffectiveUser().getEmail() ||
      file.getSharingAccess() !== DriveApp.Access.PRIVATE ||
      file.getViewers().length || file.getEditors().some(user => user.getEmail() !== owner)) {
    throw new Error("Batasi akses spreadsheet hanya untuk pemilik.");
  }
}

function json_(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty("SECRET");
    const { message, signature } = JSON.parse(e.postData.contents);
    if (!key || typeof message !== "string" || typeof signature !== "string") throw new Error();
    const expected = Utilities.base64Encode(Utilities.computeHmacSha256Signature(message,key,Utilities.Charset.UTF_8));
    let different = signature.length ^ expected.length;
    for (let i = 0; i < expected.length; i++) different |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
    if (different) throw new Error();

    const request = JSON.parse(message);
    if (!Number.isFinite(request.timestamp) || Math.abs(Date.now()-request.timestamp) > 60000 || !request.nonce) throw new Error();
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(request.nonce)) throw new Error();
      cache.put(request.nonce, "1", 130);
      return json_({ ok:true, value: run_(request,props) });
    } finally {
      lock.releaseLock();
    }
  } catch {
    return json_({ ok:false });
  }
}

function run_(request,props) {
  const { action, digest, expires, header, before, after } = request;
  const id = props.getProperty("BOOK");
  if (action === "signOut" || action === "signIn" || action === "valid") {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error();
    const key = "session_" + digest;
    if (action === "valid") return Number(props.getProperty(key)) > Date.now();
    if (action === "signOut") props.deleteProperty(key);
    else {
      checkPrivate_(id);
      const values = props.getProperties();
      for (const k of Object.keys(values)) {
        if (k.startsWith("session_") && Number(values[k]) <= Date.now()) props.deleteProperty(k);
      }
      props.setProperty(key, String(expires));
    }
    return true;
  }

  if (!["list","write"].includes(action)) throw new Error();
  checkPrivate_(id);
  const book = SpreadsheetApp.openById(id);
  let sheet = book.getSheetByName("Tracker");
  if (!sheet) {
    sheet = book.insertSheet("Tracker");
    sheet.getRange(1,1,1,header.length).setValues([header])
      .setFontWeight("bold").setBackground("#a44318").setFontColor("#ffffff");
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(1);
    sheet.setColumnWidths(1,header.length,165);
    sheet.setColumnWidth(1,350);
    SpreadsheetApp.flush();
  }
  const table = sheet.getDataRange().getDisplayValues();
  if (JSON.stringify(table[0]) !== JSON.stringify(header)) throw new Error();
  if (action === "list") return table;
  const index = table.findIndex(row => JSON.stringify(row) === JSON.stringify(before));
  if (before && index < 1) return false;
  if (after) {
    const col = header.indexOf("ID");
    if (before ? after[col] !== before[col] : table.some(row => row[col] === after[col])) return false;
    if (after.length !== header.length || after.some(value => typeof value !== "string")) throw new Error();
    // Literal text keeps formulas, dates, and links from being evaluated or reformatted.
    const rich = after.map(text => SpreadsheetApp.newRichTextValue().setText(text).build());
    const range = sheet.getRange(before ? index+1 : table.length+1,1,1,header.length);
    range.setNumberFormat("@").setRichTextValues([rich]);
  } else {
    if (!before) throw new Error();
    sheet.deleteRow(index+1);
  }
  SpreadsheetApp.flush();
  return true;
}
