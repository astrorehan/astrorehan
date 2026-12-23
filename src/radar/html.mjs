import { clean } from "./model.mjs";

const named = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", middot: "·", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", euro: "€", pound: "£", bull: "•", copy: "©" };
export const decode = value => String(value ?? "").replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, code) => {
  if (code[0] !== "#") return named[code.toLowerCase()] ?? whole;
  const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
  return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
});

// Only the text is kept. No markup from a source ever reaches the page.
export function plain(html, max = 12_000) {
  return clean(decode(String(html ?? "").slice(0, 3_000_000)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|svg|noscript|template|nav|footer|header|form|iframe)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/(td|th|dt)>/gi, ": ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/dd|\/section|\/ul|\/ol)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")), max);
}

export function scriptJSON(html, attribute, accept = Boolean) {
  for (const found of html.matchAll(new RegExp("<script\\b[^>]*" + attribute + "[^>]*>([\\s\\S]*?)</script>", "gi"))) {
    const data = JSON.parse(found[1]);
    // One page can have several blocks of the same type.
    if (accept(data)) return data;
  }
  return null;
}

// Next.js streams page data as JSON strings.
export function flight(html) {
  return [...html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/g)].map(item => JSON.parse(item[1])[1]).join("");
}
// Read one JSON value that starts at `from` inside a longer text.
export function jsonAt(text, from) {
  const pairs = { "{": "}", "[": "]" };
  const stack = [];
  for (let i = from; i < text.length; i++) {
    const char = text[i];
    if (char === "\"") {
      while (++i < text.length && text[i] !== "\"") if (text[i] === "\\") i++;
    } else if (pairs[char]) stack.push(pairs[char]);
    else if (char === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return JSON.parse(text.slice(from, i + 1));
    }
  }
  return null;
}

export function title(html) {
  const meta = name => html.match(new RegExp("<meta\\b(?=[^>]*(?:property|name)=[\"']" + name + "[\"'])[^>]*?content=(?:\"([^\"]*)\"|'([^']*)')", "i"));
  const og = meta("og:title");
  const about = meta("og:description") ?? meta("description");
  return {
    name: clean(decode(og?.[1] ?? og?.[2] ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]), 240),
    about: clean(decode(about?.[1] ?? about?.[2]), 600),
  };
}
