import { pinProblem } from "../tracker/pin.mjs";

const $ = selector => document.querySelector(selector);
const dialog = $("#pin-dialog");
const form = $("#pin-form");

function show(active) {
  $("#pin-state").textContent = active
    ? "PIN aktif. Isi di bawah untuk menggantinya."
    : "Buat PIN 6 sampai 12 angka. Setelah itu Anda bisa masuk dari perangkat mana pun tanpa kunci pemilik.";
  $("#pin-remove").hidden = !active;
}

async function send(method, pin) {
  if (form.getAttribute("aria-busy") === "true") return;
  form.setAttribute("aria-busy", "true");
  $("#pin-error").textContent = $("#pin-done").textContent = "";
  try {
    const response = await fetch("/api/pin", {
      method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: pin && JSON.stringify({ pin }),
    });
    if (response.status === 401) return location.replace("/tracker");
    const result = await response.json().catch(() => ({ error: "PIN belum bisa disimpan. Coba lagi nanti." }));
    if (!response.ok) throw new Error(result.error);
    form.reset();
    show(!!pin);
    $("#pin-done").textContent = pin ? "PIN tersimpan. Pakai PIN ini saat masuk berikutnya." : "PIN dihapus. Masuk dengan kunci pemilik.";
  } catch (error) {
    $("#pin-error").textContent = error.message;
  } finally {
    form.setAttribute("aria-busy", "false");
  }
}

if (dialog) {
  show($("#pin-state").dataset.active === "true");
  $("#pin-open").onclick = () => {
    form.reset();
    $("#pin-error").textContent = $("#pin-done").textContent = "";
    dialog.showModal();
    $("#pin-new").focus();
  };
  $("#pin-close").onclick = () => dialog.close();
  $("#pin-remove").onclick = () => { if (confirm("Hapus PIN? Anda harus masuk dengan kunci pemilik.")) send("DELETE"); };
  form.onsubmit = event => {
    event.preventDefault();
    const pin = $("#pin-new").value;
    const problem = pinProblem(pin) || (pin === $("#pin-again").value ? "" : "Kedua PIN tidak sama.");
    if (problem) $("#pin-error").textContent = problem;
    else send("POST", pin);
  };
}
