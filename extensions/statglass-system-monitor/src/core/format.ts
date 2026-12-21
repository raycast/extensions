// How numbers are written everywhere. Pure.

export const clampPct = (v: number) => Math.max(0, Math.min(100, v));

export const percent = (v: number) => `${Math.round(clampPct(v))}%`;

const BINARY = ["B", "KB", "MB", "GB", "TB", "PB"];

/** A value and its unit kept apart, so a hero can set the unit smaller. Rolls over at the rounded value: never "1024 MB". */
export function scaled(bytes: number, base: 1000 | 1024): { value: string; unit: string } {
  let v = Math.max(0, bytes);
  let i = 0;
  const digits = (n: number, unit: number) => (unit === 0 || n >= 100 ? 0 : 1);
  while (i < BINARY.length - 1 && Number(v.toFixed(digits(v, i))) >= base) {
    v /= base;
    i++;
  }
  const d = digits(Number(v.toFixed(1)), i);
  return { value: v.toFixed(d), unit: BINARY[i] };
}

/** Memory counts in 1024s and storage in 1000s, matching Activity Monitor and Finder. */
export const memorySize = (bytes: number) => Object.values(scaled(bytes, 1024)).join(" ");
export const storageSize = (bytes: number) => Object.values(scaled(bytes, 1000)).join(" ");
export const rate = (bytesPerSecond: number) => `${storageSize(bytesPerSecond)}/s`;

export const temperature = (celsius: number, unit: "c" | "f" = "c") =>
  unit === "f" ? `${Math.round((celsius * 9) / 5 + 32)} °F` : `${Math.round(celsius)} °C`;

export const watts = (w: number) => `${Math.abs(w) < 10 ? w.toFixed(1) : Math.round(w)} W`;

export const clock = (mhz: number) => (mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`);

/** "3d 4h", "2h 14m", "45m", "30s". */
export function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m`;
  return `${s}s`;
}
