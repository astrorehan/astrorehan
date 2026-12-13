import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Development has one local server. Revoke sessions there without a network round trip.
export function localSessions(directory = join(homedir(), ".astrorehan")) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const sessions = new DatabaseSync(join(directory,"sessions.sqlite"));
  sessions.exec("CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)");
  return {
    close: () => sessions.close(),
    signIn(digest, expires) {
      sessions.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      sessions.prepare("INSERT INTO sessions VALUES (?, ?)").run(digest, expires);
    },
    valid: key => !!sessions.prepare("SELECT 1 FROM sessions WHERE digest=? AND expires>?").get(key, Date.now()),
    signOut: key => sessions.prepare("DELETE FROM sessions WHERE digest=?").run(key),
  };
}
