import { Color, Icon, Image } from "@raycast/api";
import type { Json } from "./api";

/** Whole pounds, as the site writes them: £125,000. */
export function gbp(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "";
  return `£${Math.round(n).toLocaleString("en-GB")}`;
}

export function str(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

export function obj(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

export function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** A verdict's colour: green to pursue, amber for borderline, red to avoid. */
export function verdictColor(verdict: unknown): Color {
  const v = str(verdict).toLowerCase();
  if (v.startsWith("pursue")) return Color.Green;
  if (v.startsWith("borderline")) return Color.Orange;
  if (v.startsWith("avoid") || v.startsWith("pass")) return Color.Red;
  return Color.SecondaryText;
}

export function verdictIcon(verdict: unknown): Image.ImageLike {
  return { source: Icon.CircleFilled, tintColor: verdictColor(verdict) };
}

/** A score out of 100, or a dash when the strategy does not fit. */
export function scoreText(score: unknown): string {
  return typeof score === "number" ? `${Math.round(score)}` : "–";
}

/** Escapes text for a markdown table cell. */
function cell(text: string): string {
  return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

export function table(header: [string, string], rows: [string, string][]): string {
  if (!rows.length) return "";
  return [
    `| ${header[0]} | ${header[1]} |`,
    "| --- | --- |",
    ...rows.map(([a, b]) => `| ${cell(a)} | ${cell(b)} |`),
  ].join("\n");
}

/** Any figure the tools return, in words: numbers as they are, objects as "key: value". */
export function plain(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(plain).filter(Boolean).join(", ");
  return Object.entries(value as Json)
    .map(([k, v]) => `${k}: ${plain(v)}`)
    .join(", ");
}

export const STRATEGIES = [
  { value: "btl", title: "Buy-to-let" },
  { value: "hmo", title: "HMO" },
  { value: "flip", title: "Flip" },
  { value: "brrr", title: "BRRR" },
  { value: "sa", title: "Serviced accommodation" },
] as const;

export const NOT_ADVICE = "_Decision support, not financial advice._";
