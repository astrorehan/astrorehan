import { createHmac, randomUUID } from "node:crypto";
import { header, records } from "./store.mjs";

export function sheetsStore(url, secret, send = fetch) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || !secret || secret.length < 32) {
    throw new Error("Periksa konfigurasi Google Sheets.");
  }

  async function call(action, fields = {}) {
    const message = JSON.stringify({ action, timestamp: Date.now(), nonce: randomUUID(), ...fields });
    const signature = createHmac("sha256", secret).update(message).digest("base64");
    const response = await send(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, signature }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("Google Sheets tidak tersedia.");
    const result = await response.json().catch(() => null);
    if (result?.ok !== true) throw new Error("Periksa izin dan konfigurasi Google Sheets.");
    return result.value;
  }
  return {
    kind: "sheets",
    list: async () => records(await call("list", {header})),
    write: (before,after) => call("write", {header,before,after}),
    signIn: (digest,expires) => call("signIn", {digest,expires}),
    valid: async digest => (await call("valid", {digest})) === true,
    signOut: digest => call("signOut", {digest}),
    close() {},
  };
}
