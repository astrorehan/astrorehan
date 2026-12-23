import { wibNow } from "../tracker/fields.mjs";
import { decode, flight, jsonAt, plain, scriptJSON, title } from "./html.mjs";
import { clean, dateOnly, exact, facts, safeLink } from "./model.mjs";
import { SourceError } from "./net.mjs";

const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const pad = value => String(value).padStart(2, "0");
const yes = note => ({ value: "yes", note: clean(note, 400) });
const no = note => ({ value: "no", note: clean(note, 400) });
const money = (amount, unit) => Number(amount) > 0 ? Number(amount).toLocaleString("en-US") + (unit ? " " + unit : "") : "";
const stable = /^(usd[a-z]*|eur[a-z]*|gbp|dai|idr|sol|eth|xlm|btc|sgd|inr|brl|aud|cad|jpy)$/i;

// Drop empty values, then validate. A changed source fails here and not in the page.
function find(source, url, data, text, options = {}) {
  const values = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined && value !== "" && value !== null));
  const limited = clean(text, 7000);
  return { source, url: safeLink(url), facts: facts.parse(values), text: limited, ...options };
}

// One broken entry must not hide the rest of a source.
async function each(items, limit, work) {
  const queue = [...items.entries()];
  const results = [];
  const errors = [];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try { results[next[0]] = await work(next[1]); } catch (error) {
        if (error.code === "refused") { queue.length = 0; }
        errors.push(error);
      }
    }
  }));
  const list = results.flat().filter(Boolean);
  if (!list.length && errors.length) throw errors[0];
  return { finds: list, skipped: errors.length };
}

export function devpostDates(value) {
  const parts = clean(value).match(/^([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))? - (?:([A-Z][a-z]{2}) )?(\d{1,2}), (\d{4})$/);
  if (!parts) return {};
  const [, m1, d1, y1, m2, d2, y2] = parts;
  const from = months.indexOf(m1.toLowerCase()) + 1;
  const to = months.indexOf((m2 ?? m1).toLowerCase()) + 1;
  const year = Number(y1 ?? (from > to ? y2 - 1 : y2));
  const note = "Devpost menulis " + clean(value) + " tanpa jam dan zona waktu";
  return { buildStart: dateOnly(year + "-" + pad(from) + "-" + pad(d1), note), deadline: dateOnly(y2 + "-" + pad(to) + "-" + pad(d2), note) };
}
export function devpost(item) {
  const amount = plain(item.prize_amount, 60).replace(/\s+/g, "");
  const { cash = 0, other = 0 } = item.prizes_counts ?? {};
  const place = item.displayed_location?.location ?? "";
  const url = new URL(item.url).origin + "/";
  const worth = /[1-9]/.test(amount) ? amount : "";
  const invited = item.eligibility_requirement_invite_only_description;
  return find("devpost", url, {
    name: clean(item.title), organizer: clean(item.organization_name), url, rulesUrl: url + "rules",
    mode: /^online$/i.test(place) ? "online" : "unknown", inviteOnly: !!item.invite_only, ...devpostDates(item.submission_period_dates),
    prize: {
      text: [worth && "Total " + worth, cash && cash + " hadiah tunai", other && other + " hadiah lain"].filter(Boolean).join(", "),
      cash: cash ? "yes" : other ? "no" : "unknown", cashText: cash && worth ? "Total " + worth : "",
      creditText: other ? other + " hadiah nontunai. Jenisnya tidak disebut di daftar." : "",
    },
  }, [item.title, "Organizer: " + item.organization_name, "Themes: " + (item.themes ?? []).map(theme => theme.name).join(", "),
    "Submission period: " + item.submission_period_dates, invited && "Eligibility: " + invited].filter(Boolean).join("\n"));
}

export function taikaiList(html) {
  const links = scriptJSON(html, "application/ld\\+json", data => data?.itemListElement)?.itemListElement.map(item => item.url) ?? [];
  return links.filter(url => /^https:\/\/taikai\.network\/[\w-]+\/[\w.-]+\/hackathons\/[\w.-]+$/.test(url));
}
export function taikai(html, url) {
  const data = scriptJSON(html, "id=\"__NEXT_DATA__\"")?.props?.pageProps?.challengeProps?.challengeBySlug;
  if (!data?.name) throw new SourceError("Bentuk halaman TAIKAI berubah.", "shape");
  const steps = data.steps ?? [];
  const step = pattern => steps.find(item => pattern.test(item.name));
  const after = item => item && steps.slice(steps.indexOf(item) + 1).find(next => next.startDate)?.startDate;
  const building = step(/build|hack|develop|submission(?! (screen|review))/i);
  const results = step(/result|winner|award|announce/i);
  const end = after(building);
  const unit = data.prizeCurrency?.name ?? "";
  const pool = money(data.prize, unit);
  const guides = (data.customLinks ?? []).map(item => ({ label: clean(item.title, 120), url: safeLink(item.url), quote: "" })).filter(item => item.url);
  return find("taikai", url, {
    name: clean(data.name), organizer: clean(data.organization?.name), url,
    summary: clean(data.shortDescription, 700),
    registrationStart: exact(data.startParticipantRegistrationDate), registrationEnd: exact(data.endParticipantRegistrationDate),
    buildStart: exact(building?.startDate), deadline: exact(end, "Awal tahap setelah " + (building?.name ?? "")), announcement: exact(results?.startDate),
    prize: { text: pool, cash: pool && stable.test(unit) ? "yes" : "unknown", cashText: stable.test(unit) ? pool : "" },
    solo: data.maxMembersPerProject === 1 ? yes("Maksimal 1 anggota per proyek") : undefined,
    evidence: guides.slice(0, 6),
  }, [data.name, data.shortDescription, steps.map(item => item.name + ": " + item.startDate).join("\n"),
    data.maxMembersPerProject && "Maximum members per project: " + data.maxMembersPerProject].filter(Boolean).join("\n"),
  { ended: !!data.isClosed || (end ? Date.parse(end) < Date.now() : true) });
}

export function hackquestList(html) {
  const data = flight(html);
  const seen = new Map();
  for (const found of data.matchAll(/\{"data":\[\{/g)) {
    const items = jsonAt(data, found.index)?.data ?? [];
    for (const item of items) if (item.alias && item.timeline) seen.set(item.alias, item);
  }
  if (!seen.size && !/"data":\[\]/.test(data)) throw new SourceError("Bentuk halaman HackQuest berubah.", "shape");
  return [...seen.values()];
}
export function hackquest(item, html = "") {
  const url = "https://www.hackquest.io/hackathons/" + encodeURIComponent(item.alias);
  const zone = item.timeline.timeZone ? "Zona asal " + item.timeline.timeZone : "";
  const units = [...new Set((item.rewards ?? []).map(reward => reward.currency).filter(Boolean))];
  const pool = money(item.totalRewards, units[0] ?? "");
  const mode = { ONLINE: "online", OFFLINE: "offline", HYBRID: "hybrid" }[item.info?.mode] ?? "unknown";
  const about = html ? plain(html, 7000) : "";
  return find("hackquest", url, {
    name: clean(item.name), organizer: clean(item.info?.host), url, mode, summary: clean(item.info?.intro, 700),
    registrationStart: exact(item.timeline.registrationOpen, zone), registrationEnd: exact(item.timeline.registrationClose, zone),
    buildStart: exact(item.timeline.submissionOpen, zone), deadline: exact(item.timeline.submissionClose, zone), announcement: exact(item.timeline.rewardTime, zone),
    prize: { text: pool, cash: pool && units.length && units.every(unit => stable.test(unit)) ? "yes" : "unknown", cashText: units.every(unit => stable.test(unit)) ? pool : "" },
  }, about || [item.name, item.info?.intro].join("\n"));
}

export function superteam(listing) {
  const url = "https://superteam.fun/earn/listing/" + encodeURIComponent(listing.slug);
  const about = plain(listing.description, 7000);
  const pool = money(listing.rewardAmount, listing.token);
  const region = clean(listing.region);
  const places = Object.values(listing.rewards ?? {}).filter(value => Number(value) > 0);
  const agents = { HUMAN_ONLY: "Superteam menandai lomba ini hanya untuk peserta manusia. Agen tidak boleh mengirim sendiri." }[listing.agentAccess];
  return find("superteam", url, {
    name: clean(listing.title), organizer: clean(listing.sponsor?.name), url, mode: "online",
    buildStart: exact(listing.publishedAt) && dateOnly(exact(listing.publishedAt).date, "Tanggal terbit"), deadline: exact(listing.deadline, "Zona asal UTC"),
    announcement: exact(listing.commitmentDate),
    indonesia: /^global$/i.test(region) ? yes("Region: Global") : /indonesia/i.test(region) ? yes("Region: " + region) : region ? no("Region: " + region) : undefined,
    prize: { text: pool && pool + (places.length ? " (" + places.length + " pemenang)" : ""), cash: pool && stable.test(listing.token) ? "yes" : "unknown", cashText: stable.test(listing.token) ? pool : "" },
    requirements: listing.requirements ? [plain(listing.requirements, 300)] : undefined,
    aiRule: agents ? { value: "conditional", note: agents } : undefined,
  }, [listing.title, "Region: " + region, about].join("\n"));
}

// The API also returns participants. Read only the fields below.
export function devfolio(item) {
  const setting = item.hackathon_setting ?? {};
  const url = "https://" + item.slug + ".devfolio.co/";
  const zone = item.timezone ? "Zona asal " + item.timezone : "";
  const prizes = (item.prizes ?? []).map(prize => clean([prize.name, plain(prize.desc, 120)].filter(Boolean).join(": "), 160)).filter(Boolean);
  const site = safeLink(setting.site);
  return find("devfolio", url, {
    name: clean(item.name), url, mode: item.is_online ? "online" : "offline",
    registrationStart: exact(setting.reg_starts_at, zone), registrationEnd: exact(setting.reg_ends_at, zone),
    buildStart: exact(item.starts_at, zone), deadline: exact(item.ends_at, zone), announcement: exact(setting.winner_announce_at, zone),
    solo: item.team_min === 1 ? yes("Tim minimal 1 orang, maksimal " + (item.team_size ?? "?")) : item.team_min > 1 ? no("Tim minimal " + item.team_min + " orang") : undefined,
    prize: { text: prizes.slice(0, 5).join("; ").slice(0, 400) },
    evidence: site ? [{ label: "Situs penyelenggara", url: site, quote: "" }] : undefined,
  }, [item.name, item.tagline, plain(item.desc, 6000), "Team size: " + item.team_min + " to " + item.team_size].filter(Boolean).join("\n"));
}

export function devgrantsList(html) {
  return [...new Set([...html.matchAll(/https:\/\/devgrantsdaily\.com\/items\/[\w-]+\//g)].map(item => item[0]))];
}
const readDate = value => {
  const [, day, month, year] = clean(value).match(/(\d{1,2}) ([A-Z][a-z]+) (20\d\d)/) ?? [];
  const index = months.indexOf(month?.slice(0, 3).toLowerCase());
  return day && index >= 0 ? year + "-" + pad(index + 1) + "-" + pad(day) : "";
};
export function devgrants(html, url) {
  const article = html.match(/<article\b[\s\S]*?<\/article>/)?.[0] ?? "";
  const field = Object.fromEntries([...article.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)].map(item => [plain(item[1], 60), plain(item[2], 700)]));
  const name = plain(article.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1], 240);
  if (!name || !field.Deadline) throw new SourceError("Bentuk halaman DevGrants berubah.", "shape");
  const official = safeLink(decode(article.match(/<a class="button" href="([^"]+)"/)?.[1]));
  const origin = safeLink(decode(article.match(/<strong>Source<\/strong>[\s\S]{0,40}?<a href="([^"]+)"/)?.[1]));
  const body = plain(article.match(/<div class="item__body">([\s\S]*?)<div class="item__source">/)?.[1], 5000);
  const checked = plain(article, 20_000).match(/Checked against the organizer's page ([\w ]+20\d\d)/)?.[1];
  const place = field["Who can apply"] ?? "";
  const region = [field.Regions, place].filter(Boolean).join(". ");
  const indonesia = /except[^.]*(\bID\b|Indonesia)/i.test(place) ? no(place)
    : /\b(worldwide|anywhere|anyone)\b/i.test(region) || /\b(ID|Indonesia)\b/.test(region) ? yes(region)
    : field.Regions && !/asia|global/i.test(field.Regions) ? no(region) : undefined;
  const amount = field.Amount && !/not stated/i.test(field.Amount) ? field.Amount : "";
  // "$5,000 in prizes" can still be goods or credits. Only a clear word counts as cash.
  const cash = /\bcash\b|\bpaid in\b|\b(USDC|USDT|XLM|XTM|ETH|SOL)\b|\bgrants?\b/i.test(amount);
  const credit = /\b(credits?|vouchers?|coupons?|licen[cs]es?|goodies|kits?|membership|swag)\b/i.test(amount);
  const note = "Tanggal dari DevGrants Daily tanpa jam";
  const until = readDate(field.Deadline);
  return find("devgrants", url, {
    name, organizer: field.Organizer, url: official || undefined, rulesUrl: origin && origin !== official ? origin : undefined,
    summary: plain(article.match(/<p class="item__summary">([\s\S]*?)<\/p>/)?.[1], 700),
    mode: /online/i.test(field.Format) ? /hybrid|in person|on site/i.test(field.Format) ? "hybrid" : "online" : /person|site|offline/i.test(field.Format) ? "offline" : "unknown",
    buildStart: dateOnly(readDate(field.Opens), note), deadline: dateOnly(until, note), indonesia,
    prize: { text: amount.slice(0, 400), cash: cash ? "yes" : "unknown", cashText: cash ? amount.slice(0, 300) : "", creditText: credit ? amount.slice(0, 300) : "" },
    uncertain: until ? undefined : ["DevGrants menandai tenggat sebagai " + (/^none$/i.test(field.Deadline) ? "tidak disebut" : field.Deadline.slice(0, 120)) + "."],
    evidence: [official && { label: "Halaman resmi", url: official, quote: "" }, origin && { label: "Sumber DevGrants", url: origin, quote: checked ? "Dicek DevGrants pada " + checked : "" }].filter(Boolean),
  }, [name, field.Eligibility, "Who can apply: " + place, "Amount: " + amount, "Opens: " + (field.Opens ?? ""), "Deadline: " + field.Deadline, body].filter(Boolean).join("\n"),
  { ended: !!until && until < wibNow().slice(0, 10) });
}

// Each source uses the public list that its own site shows. No login and no challenge is bypassed.
export const adapters = {
  async devpost(read, { pause }) {
    const finds = [];
    let skipped = 0;
    for (let page = 1; page <= 12; page++) {
      const { text } = await read("https://devpost.com/api/hackathons?status[]=open&status[]=upcoming&challenge_type[]=online&order_by=deadline&page=" + page);
      const data = JSON.parse(text);
      if (!Array.isArray(data.hackathons)) throw new SourceError("Bentuk daftar Devpost berubah.", "shape");
      for (const item of data.hackathons) try { finds.push(devpost(item)); } catch { skipped++; }
      if (data.hackathons.length === 0 || page * (data.meta?.per_page ?? 9) >= (data.meta?.total_count ?? 0)) break;
      await pause(350);
    }
    return { finds, skipped };
  },
  async taikai(read, { ended }) {
    const links = taikaiList((await read("https://taikai.network/hackathons")).text);
    if (!links.length) throw new SourceError("Daftar TAIKAI kosong atau berubah.", "shape");
    return each(links.filter(url => !ended.has(url)), 2, async url => taikai((await read(url)).text, url));
  },
  async hackquest(read) {
    const items = hackquestList((await read("https://www.hackquest.io/hackathons")).text);
    const current = items.filter(item => Date.parse(item.timeline.submissionClose) > Date.now());
    return each(current, 2, async item => {
      const page = await read("https://www.hackquest.io/hackathons/" + encodeURIComponent(item.alias)).catch(() => null);
      return hackquest(item, page?.text);
    });
  },
  async superteam(read) {
    const list = JSON.parse((await read("https://superteam.fun/api/listings?type=hackathon")).text);
    if (!Array.isArray(list)) throw new SourceError("Bentuk daftar Superteam berubah.", "shape");
    const current = list.filter(item => item.slug && item.status === "OPEN" && Date.parse(item.deadline) > Date.now());
    return each(current, 2, async item => {
      const page = await read("https://superteam.fun/earn/listing/" + encodeURIComponent(item.slug));
      const listing = { ...item, ...scriptJSON(page.text, "id=\"__NEXT_DATA__\"")?.props?.pageProps?.listing };
      // The same list also has writing and promotion tasks.
      const builds = !listing.skills?.length || listing.skills.some(skill => /frontend|backend|blockchain|mobile|fullstack/i.test(skill.skills));
      return builds ? superteam(listing) : null;
    });
  },
  async devfolio(read) {
    const { text } = await read("https://api.devfolio.co/api/search/hackathons", { method: "POST", body: JSON.stringify({ type: "application_open", from: 0, size: 60 }) });
    const list = JSON.parse(text).hits?.hits;
    if (!Array.isArray(list)) throw new SourceError("Bentuk daftar Devfolio berubah.", "shape");
    return each(list.map(item => item._source).filter(item => item.is_online && !item.private && /^[\w-]+$/.test(item.slug)), 4, async item => devfolio(item));
  },
  async devgrants(read, { ended }) {
    const links = devgrantsList((await read("https://devgrantsdaily.com/type/hackathon/")).text);
    if (!links.length) throw new SourceError("Daftar DevGrants kosong atau berubah.", "shape");
    return each(links.filter(url => !ended.has(url)).slice(0, 60), 3, async url => devgrants((await read(url)).text, url));
  },
};

// Read one official page. Used for a submitted link and to complete an aggregator entry.
export async function officialPage(read, url) {
  const page = await read(url, { limit: 3_000_000, timeout: 12_000 });
  const { name, about } = title(page.text);
  const text = [name, about, plain(page.text, 7000)].filter(Boolean).join("\n");
  if (text.length < 40) throw new SourceError("Halaman tidak memuat teks yang bisa dibaca.");
  return { ...find("page", url, { url }, text, { ai: page.ai }), title: name };
}

export function postLink(value) {
  let url;
  try { url = new URL(value); } catch { return ""; }
  const [, user, id] = /^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/i.test(url.hostname) ? url.pathname.match(/^\/(\w{1,20}|i\/web)\/status(?:es)?\/(\d{1,25})/) ?? [] : [];
  return id ? "https://x.com/" + (user === "i/web" ? "i" : user) + "/status/" + id : "";
}
// X publishes this endpoint for programs, without a login. Only an owner or agent request for one post uses it, never a scan.
export async function readPost(fetcher, url) {
  const page = await fetcher("https://publish.x.com/oembed?omit_script=1&dnt=true&url=" + encodeURIComponent(url), { limit: 200_000, timeout: 12_000 });
  if (page.status !== 200) {
    throw new SourceError([403, 404].includes(page.status) ? "Post X tidak ada, atau akunnya terkunci." : "X menjawab HTTP " + page.status + ".", "refused");
  }
  const data = JSON.parse(page.text);
  const body = String(data.html).match(/<p\b[^>]*>([\s\S]*)<\/p>/)?.[1];
  const text = plain(body, 6000);
  if (!text) throw new SourceError("Post X tidak memuat teks.");
  return { text: "Post by " + clean(data.author_name, 120) + ":\n" + text, short: [...new Set(text.match(/https:\/\/t\.co\/\w+/g) ?? [])] };
}
