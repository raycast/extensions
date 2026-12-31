/** Normalizes a MAC address to the AA-BB-CC-DD-EE-FF form the router stores. Returns undefined when invalid. */
export function normalizeMac(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const hex = input.replace(/[^0-9a-fA-F]/g, "");
  if (hex.length !== 12 || /[^0-9a-fA-F:\-.\s]/.test(input.trim())) return undefined;
  return hex.toUpperCase().match(/.{2}/g)!.join("-");
}

export function sameMac(a: unknown, b: unknown): boolean {
  const left = normalizeMac(a);
  return left !== undefined && left === normalizeMac(b);
}

export function isEmptyMac(mac: string | undefined): boolean {
  return !mac || mac === "00-00-00-00-00-00";
}

/** Colon form for display and copying, which most tools expect. */
export function displayMac(mac: string): string {
  return mac.replace(/-/g, ":");
}

export function isIPv4(input: unknown): input is string {
  if (typeof input !== "string") return false;
  const parts = input.trim().split(".");
  return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

/** Router fields often hold "0.0.0.0" or "::" for "not set". */
export function presentIp(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const value = input.split("/")[0].trim();
  if (!value || value === "0.0.0.0" || value === "::") return undefined;
  return value;
}

export function isLocallyAdministered(mac: string): boolean {
  const first = parseInt(mac.slice(0, 2), 16);
  return Number.isFinite(first) && (first & 0x02) !== 0;
}

export function toBool(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  return ["yes", "true", "on", "1"].includes(String(value).toLowerCase());
}

export function toNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** Validates a port ("443") or, when allowed, a range ("8000-9000"). Returns the normalized text. */
export function normalizePort(input: string, allowRange: boolean): string | undefined {
  const parts = input.includes("-") && allowRange ? input.split("-").map((p) => p.trim()) : [input.trim()];
  if (parts.length < 1 || parts.length > (allowRange ? 2 : 1)) return undefined;
  for (const part of parts) {
    if (!/^\d+$/.test(part) || Number(part) < 1 || Number(part) > 65535) return undefined;
  }
  if (parts.length === 2 && Number(parts[0]) > Number(parts[1])) return undefined;
  return parts.join("-");
}
