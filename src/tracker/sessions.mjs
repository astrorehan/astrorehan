import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Development has one local server. Revoke sessions there without a network round trip.
export function localSessions(directory = join(homedir(), ".astrorehan")) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const sessions = new DatabaseSync(join(directory,"sessions.sqlite"));
  sessions.exec(`CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pin (single INTEGER PRIMARY KEY CHECK (single=1), hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pin_attempts (client TEXT NOT NULL, at INTEGER NOT NULL)`);
  const run = (sql, ...values) => sessions.prepare(sql).run(...values);
  const count = (sql, ...values) => sessions.prepare("SELECT count(*) AS n FROM pin_attempts " + sql).get(...values).n;
  return {
    close: () => sessions.close(),
    signIn(digest, expires) {
      run("DELETE FROM sessions WHERE expires<=?", Date.now());
      run("INSERT INTO sessions VALUES (?, ?)", digest, expires);
    },
    valid: key => !!sessions.prepare("SELECT 1 FROM sessions WHERE digest=? AND expires>?").get(key, Date.now()),
    signOut: key => run("DELETE FROM sessions WHERE digest=?", key),
    // The same rules as tracker_pin in Supabase.
    async pin(action, hash, client) {
      const saved = sessions.prepare("SELECT hash FROM pin").get()?.hash;
      if (action === "has") return saved ? "ok" : "none";
      if (action === "set") {
        run("INSERT INTO pin VALUES (1, ?) ON CONFLICT (single) DO UPDATE SET hash=excluded.hash", hash);
        run("DELETE FROM pin_attempts");
        return "ok";
      }
      if (action === "clear") {
        run("DELETE FROM pin");
        return "ok";
      }
      if (!saved) return "none";
      const now = Date.now();
      run("DELETE FROM pin_attempts WHERE at<?", now - 86_400_000);
      if (count("") >= 30 || count("WHERE client=? AND at>?", client, now - 900_000) >= 5) return "locked";
      if (saved === hash) {
        run("DELETE FROM pin_attempts WHERE client=?", client);
        return "ok";
      }
      run("INSERT INTO pin_attempts VALUES (?, ?)", client, now);
      return "wrong";
    },
  };
}
