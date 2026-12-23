export const pinPattern = "\\d{6,12}";

// The server and the PIN dialog share these rules. An empty text means the PIN is good.
export function pinProblem(pin) {
  if (typeof pin !== "string" || !/^\d{6,12}$/.test(pin)) return "PIN harus 6 sampai 12 angka.";
  const steps = new Set([...pin].slice(1).map((digit, i) => (digit - pin[i] + 10) % 10));
  const half = pin.length / 2;
  const repeated = [2, 3].some(size => pin.length % size === 0 && pin === pin.slice(0, size).repeat(pin.length / size));
  if (steps.size === 1 || repeated || (Number.isInteger(half) && pin.slice(0, half) === pin.slice(half))) return "PIN ini mudah ditebak. Pakai angka lain.";
  return "";
}
