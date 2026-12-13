import { mkdirSync, existsSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { readSheet } from "read-excel-file/node";
import writeExcel from "write-excel-file/node";
import lockfile from "proper-lockfile";
import { cells, columns, header, records } from "./store.mjs";
import { localSessions } from "./sessions.mjs";

export async function workbookStore(directory = join(homedir(), ".astrorehan")) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, "Tracker.xlsx");
  const legacy = join(directory, "tracker.sqlite");

  async function locked(work) {
    const release = await lockfile.lock(path, { realpath: false, retries: { retries: 10, minTimeout: 35, maxTimeout: 500 } });
    try { return await work(); } finally { await release(); }
  }
  async function replace(table) {
    records(table);
    const heading = header.map(value => ({ value, fontWeight: "bold", backgroundColor: "#A44318", textColor: "#FFFFFF" }));
    const data = [heading, ...table.slice(1).map(row => row.map(value => ({ value, type: String })))];
    const buffer = await writeExcel(data, {
      sheet: "Tracker", stickyRowsCount: 1, stickyColumnsCount: 1,
      autoFilter: { from: {row:1, column:1}, to: {row:data.length, column:header.length} },
      columns: Object.keys(columns).map(key => ({ width: ["name","rules","folder","notes","id"].includes(key) ? 44 : 24 })),
    }).toBuffer();
    // Verify the actual file before replacing the last good copy.
    const result = records(await readSheet(buffer, "Tracker", { trim: false }));
    if (JSON.stringify(result.map(cells)) !== JSON.stringify(table.slice(1))) throw new Error("Verifikasi XLSX gagal.");
    const temp = path + "." + randomUUID() + ".tmp";
    try {
      await writeFile(temp,buffer,{mode:0o600});
      await rename(temp,path);
    } finally { await rm(temp,{force:true}); }
  }

  // Import the previous local database once. Keep the original as a backup.
  await locked(async () => {
    if (existsSync(path)) return;
    const table = [header];
    if (existsSync(legacy)) {
      const source = new DatabaseSync(legacy,{readOnly:true});
      try {
        for (const row of source.prepare("SELECT data FROM tracker_entries").all()) table.push(cells(JSON.parse(row.data)));
      } finally { source.close(); }
    }
    await replace(table);
  });

  const list = async () => records(await readSheet(path,"Tracker",{trim:false}));
  return {
    kind: "xlsx", list, ...localSessions(directory),
    write: (before, after) => locked(async () => {
      const current = (await list()).map(cells);
      const index = current.findIndex(row => JSON.stringify(row) === JSON.stringify(before));
      if (before && index < 0) return false;
      if (!before) current.push(after);
      else if (after) current[index] = after;
      else current.splice(index,1);
      await replace([header,...current]);
      return true;
    }),
  };
}
