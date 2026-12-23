import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getSecret } from "astro:env/server";
import { createStore } from "./store.mjs";
import { sheetsStore } from "./sheets.mjs";
import { supabase, supabaseStore } from "./supabase.mjs";
import { withSnapshots } from "./cache.mjs";
import { pinProblem } from "./pin.mjs";

const name = import.meta.env.PROD ? "__Host-tracker" : "tracker";
const ttl = 12 * 3600;
const options = {
  path: "/", httpOnly: true, sameSite: "strict", secure: import.meta.env.PROD,
};
export const privacy = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
};
const owner = () => getSecret("TRACKER_OWNER_KEY");
const token = () => getSecret("TRACKER_MCP_TOKEN");
const remoteToken = () => getSecret("TRACKER_REMOTE_TOKEN");
const sheetsURL = () => getSecret("TRACKER_SHEETS_URL");
const sheetsKey = () => getSecret("TRACKER_SHEETS_SECRET");
const databaseURL = () => getSecret("TRACKER_SUPABASE_URL");
const databaseKey = () => getSecret("TRACKER_SUPABASE_SECRET");
// Supabase comes first. Without it, the server uses Sheets, or a local workbook in development.
const remote = () => databaseURL() || databaseKey() ? [databaseURL(), databaseKey()] : [sheetsURL(), sheetsKey()];
const local = () => import.meta.env.DEV && !remote().some(Boolean);
export const configured = () => {
  const [url, key] = remote();
  return !!(owner()?.length >= 32 && owner() !== token() &&
    (local() || (url && key?.length >= 32 && ![owner(), token()].includes(key))));
};
let database;
export function useDatabase() {
  if (!databaseURL() && !databaseKey()) return null;
  return database ??= supabase(databaseURL(), getSecret("TRACKER_SUPABASE_KEY"), databaseKey());
}

async function connect() {
  if (import.meta.env.DEV && local()) {
    const { workbookStore } = await import("./local.mjs");
    return workbookStore(getSecret("TRACKER_LOCAL_DIR"));
  }
  const call = useDatabase();
  const db = call ? supabaseStore(call) : sheetsStore(sheetsURL(), sheetsKey());
  if (import.meta.env.DEV) {
    const { localSessions } = await import("./sessions.mjs");
    const { signIn, valid, signOut } = localSessions(getSecret("TRACKER_LOCAL_DIR"));
    return { ...db, signIn, valid, signOut };
  }
  return db;
}

let connection;
export function store() {
  return connection ??= connect().then(createStore).then(db => withSnapshots(db))
    .catch(err => { connection = undefined; throw err; });
}

function matches(candidate, secret) {
  if (!configured() || !secret || secret.length < 32 || typeof candidate !== "string") return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a,b);
}
const digest = session => createHmac("sha256", owner()).update(remote()[0] || "xlsx").update(session).digest("hex");

async function start(cookies) {
  const session = randomBytes(32).toString("base64url");
  const db = await store();
  await db.signIn(digest(session), Date.now() + ttl * 1000);
  if (import.meta.env.DEV && !db.snapshot()) void db.list().catch(() => {});
  cookies.set(name, session, { ...options, maxAge: ttl });
}
export async function login(cookies, key) {
  if (!matches(key, owner())) return false;
  await start(cookies);
  return true;
}

// The database gets only this value. Without the owner key, nobody can test PINs against it.
const keyed = (kind, value) => createHmac("sha256", owner()).update(kind + "|" + value).digest("hex");
let pinSeen = 0;
export async function hasPin() {
  if (!configured()) return false;
  if (Date.now() - pinSeen < 60_000) return true;
  // The owner key still works when this check fails.
  try {
    const found = await (await store()).pin?.("has") === "ok";
    if (found) pinSeen = Date.now();
    return found;
  } catch { return false; }
}
// Returns "ok", "wrong", "locked" or "none".
export async function loginPin(cookies, pin, address) {
  if (!configured() || pinProblem(pin)) return "wrong";
  const result = await (await store()).pin?.("check", keyed("pin", pin), keyed("client", address)) ?? "none";
  if (result === "ok") await start(cookies);
  return result;
}
export async function savePin(pin) {
  const db = await store();
  if (!db.pin) throw new Error("PIN memerlukan Supabase.");
  await (pin ? db.pin("set", keyed("pin", pin)) : db.pin("clear"));
  pinSeen = pin ? Date.now() : 0;
}
export async function logout(cookies) {
  const session = cookies.get(name)?.value;
  if (session && configured()) await (await store()).signOut(digest(session));
  cookies.delete(name, options);
}
export async function isOwner(cookies) {
  const session = cookies.get(name)?.value;
  if (!configured() || !session) return false;
  return (await store()).valid(digest(session));
}
export function isAgent(request) {
  const auth = request.headers.get("authorization");
  return !request.headers.has("origin") && auth?.startsWith("Bearer ") && matches(auth.slice(7), token());
}
// Cloud clients such as Claude Duet use their own token, so it can be revoked separately.
export function isRemoteAgent(request) {
  const auth = request.headers.get("authorization");
  return !!auth?.startsWith("Bearer ") && ![owner(), token(), sheetsKey(), databaseKey()].includes(remoteToken()) &&
    matches(auth.slice(7), remoteToken());
}
export function isCron(request) {
  const auth = request.headers.get("authorization");
  return !!auth?.startsWith("Bearer ") && matches(auth.slice(7), getSecret("CRON_SECRET"));
}
export function sameOrigin(request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
