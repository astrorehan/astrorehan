import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

export const agentName = "LombaRadar";
const userAgent = agentName + "/1.0 (personal hackathon calendar)";

export class SourceError extends Error {
  constructor(message, code = "failed") { super(message); this.name = "SourceError"; this.code = code; }
}

const internal = new BlockList();
for (const [range, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) internal.addSubnet(range, bits, "ipv4");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
const reservedV6 = new BlockList();
for (const [range, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]]) reservedV6.addSubnet(range, bits, "ipv6");

export function publicAddress(address) {
  const kind = isIP(address);
  if (kind === 4) return !internal.check(address, "ipv4");
  return kind === 6 && publicV6.check(address, "ipv6") && !reservedV6.check(address, "ipv6");
}

// The check runs on the address that the socket uses, so a second DNS answer cannot bypass it.
function publicLookup(host, options, done) {
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error);
    if (!addresses.length || !addresses.every(item => publicAddress(item.address))) {
      return done(new SourceError("Alamat ini tidak boleh dibuka.", "address"));
    }
    if (options.all) done(null, addresses);
    else done(null, addresses[0].address, addresses[0].family);
  });
}

export function checkURL(value) {
  let url;
  try { url = new URL(value); } catch { throw new SourceError("Tautan tidak valid.", "address"); }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || url.port || url.username || url.password || !host.includes(".") && !isIP(host)) {
    throw new SourceError("Gunakan tautan HTTPS publik.", "address");
  }
  if (isIP(host) && !publicAddress(host)) throw new SourceError("Alamat ini tidak boleh dibuka.", "address");
  return url;
}

function once(url, { method, body, headers, limit, timeout }) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method, lookup: publicLookup, signal: AbortSignal.timeout(timeout),
      headers: {
        "user-agent": userAgent, accept: "text/html,application/json;q=0.9,*/*;q=0.5", "accept-language": "en",
        "accept-encoding": "gzip, deflate, br", ...(body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : {}), ...headers,
      },
    }, res => {
      const fail = error => { res.destroy(); reject(error); };
      const encoding = res.headers["content-encoding"];
      const decoder = encoding === "gzip" ? createGunzip() : encoding === "br" ? createBrotliDecompress() : encoding === "deflate" ? createInflate() : null;
      const stream = decoder ? res.pipe(decoder) : res;
      const chunks = [];
      let size = 0;
      res.on("error", fail);
      stream.on("error", fail);
      stream.on("data", chunk => {
        size += chunk.length;
        if (size > limit) return fail(new SourceError("Halaman terlalu besar.", "size"));
        chunks.push(chunk);
      });
      stream.on("end", () => resolve({ status: res.statusCode, headers: res.headers, url: url.href, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", error => reject(error.name === "AbortError" || error.name === "TimeoutError" ? new SourceError("Sumber terlalu lama menjawab.", "timeout") : error));
    req.end(body);
  });
}

export async function open(value, options = {}) {
  const { method = "GET", body, headers = {}, limit = 4_000_000, timeout = 15_000 } = options;
  let url = checkURL(value);
  for (let hop = 0; hop < 4; hop++) {
    const result = await once(url, { method, body, headers, limit, timeout });
    if (![301, 302, 303, 307, 308].includes(result.status) || !result.headers.location) return result;
    if (method !== "GET") throw new SourceError("Sumber mengalihkan permintaan.");
    url = checkURL(new URL(result.headers.location, url).href);
  }
  throw new SourceError("Terlalu banyak pengalihan.");
}

// Longest matching rule wins, as in RFC 9309.
export function readRobots(text, path) {
  const groups = [];
  let group;
  let naming = false;
  for (const raw of text.split(/\r?\n/)) {
    const [, field, value] = raw.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!field) continue;
    const name = field.toLowerCase();
    if (name === "user-agent") {
      if (!naming) groups.push(group = { agents: [], rules: [], ai: true });
      group.agents.push(value.toLowerCase());
      naming = true;
      continue;
    }
    if (!group) continue;
    naming = false;
    if ((name === "allow" || name === "disallow") && value) group.rules.push({ allow: name === "allow", value });
    if (name === "content-signal" && /ai-input\s*=\s*no|use\s*=\s*reference/i.test(value)) group.ai = false;
  }
  const own = groups.filter(item => item.agents.some(name => name !== "*" && agentName.toLowerCase().startsWith(name)));
  const active = own.length ? own : groups.filter(item => item.agents.includes("*"));
  const pattern = value => new RegExp("^" + value.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
  const best = active.flatMap(item => item.rules).filter(rule => pattern(rule.value).test(path))
    .sort((a, b) => b.value.length - a.value.length || Number(b.allow) - Number(a.allow))[0];
  return { allowed: best?.allow ?? true, ai: active.every(item => item.ai) };
}

// One reader per scan. It checks robots.txt once per host and never retries a refusal.
export function reader(fetcher = open) {
  const hosts = new Map();
  async function policy(url) {
    if (!hosts.has(url.host)) hosts.set(url.host, fetcher(url.origin + "/robots.txt", { limit: 600_000, timeout: 10_000 }));
    const result = await hosts.get(url.host);
    if (result.status === 404 || result.status === 410) return { allowed: true, ai: true };
    if (result.status !== 200) throw new SourceError("Situs menolak akses otomatis.", "refused");
    if (/^\s*</.test(result.text)) return { allowed: true, ai: true };
    return readRobots(result.text, url.pathname + url.search);
  }
  return async function read(value, options) {
    const url = checkURL(value);
    const { allowed, ai } = await policy(url);
    if (!allowed) throw new SourceError("robots.txt melarang halaman ini.", "refused");
    const result = await fetcher(url.href, options);
    if ([401, 403, 405, 429].includes(result.status) || result.headers?.["cf-mitigated"]) {
      throw new SourceError("Situs menolak akses otomatis (HTTP " + result.status + ").", "refused");
    }
    if (result.status !== 200) throw new SourceError("Sumber menjawab HTTP " + result.status + ".");
    // A redirect can end on a host with other rules.
    if (result.url && new URL(result.url).host !== url.host) {
      const final = await policy(new URL(result.url));
      if (!final.allowed) throw new SourceError("robots.txt melarang halaman ini.", "refused");
      return { ...result, ai: ai && final.ai };
    }
    return { ...result, ai };
  };
}
