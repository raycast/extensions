export function formatNumber(value: number | null | undefined): string {
  return value == null ? "—" : value.toLocaleString("en-US");
}

export function formatGp(value: number | null | undefined): string {
  return value == null ? "—" : `${formatNumber(value)} gp`;
}

export function formatGpSigned(value: number | null | undefined): string {
  return value != null && value > 0 ? `+${formatGp(value)}` : formatGp(value);
}

export function formatShort(value: number | null | undefined): string {
  if (value == null) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${trimDecimals(abs / 1e9, 2)}B`;
  if (abs >= 1e6) return `${sign}${trimDecimals(abs / 1e6, 2)}M`;
  if (abs >= 1e4) return `${sign}${trimDecimals(abs / 1e3, 1)}K`;
  return formatNumber(value);
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return "0.0%";
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}%`;
}

export function timeAgo(unixSeconds: number | null | undefined): string {
  if (!unixSeconds) return "never";
  const minutes = Math.floor((Date.now() / 1000 - unixSeconds) / 60);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function sparkline(values: number[]): string {
  const bars = "▁▂▃▄▅▆▇█";
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return values.map((v) => bars[Math.round(((v - min) / range) * (bars.length - 1))]).join("");
}

export function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function trimDecimals(value: number, digits: number): string {
  return value.toFixed(digits).replace(/\.?0+$/, "");
}
