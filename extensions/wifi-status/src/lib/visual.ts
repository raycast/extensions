/**
 * The extension's visual language, drawn as SVG for Raycast's markdown: large rounded cards without borders, two type roles, neutral greys and one warm accent.
 *
 * - Labels: small UPPERCASE Departure Mono with wide letter spacing, mid-grey ("SIGNAL", "LOSS", "DONE").
 * - Values: large system sans, regular weight, near-black ("−52", "3.1", "500").
 * - Color: greys, plus one warm accent for the thing in focus (the chart line, the problem node, the filled
 *   share of a bar, a problem value). Green and red appear only inside small tinted delta pills.
 *
 * Light and dark: every SVG carries one palette, the one for Raycast's appearance when it is drawn
 * (`setAppearance`, from `environment.appearance`), so a transparent chart reads on Raycast's own background even
 * when macOS uses the other appearance. Departure Mono is embedded (an image can't load an outside font);
 * values use the system sans, which an image can use.
 */
import { DEPARTURE_MONO_WOFF2 } from "./font-data";
import type { Tone } from "./types";

export type BandSpec =
  /** Lower is better: below `green` is good, up to `red` degraded, above bad. */
  | { kind: "lower"; green: number; red: number }
  /** Higher is better: at or above `green` good, down to `red` degraded, below bad. */
  | { kind: "higher"; green: number; red: number };

const BASE = `
@font-face{font-family:"Departure Mono";src:url(data:font/woff2;base64,${DEPARTURE_MONO_WOFF2}) format("woff2")}
text{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Helvetica,Arial,sans-serif;font-weight:400;font-variant-numeric:tabular-nums}
.lbl{font-family:"Departure Mono",ui-monospace,"SF Mono",Menlo,monospace;letter-spacing:.06em}`;

/** One palette per image, picked from Raycast's own appearance when the image is drawn (not macOS's). */
const THEMES = {
  dark: `.card{fill:#232324}.ink{fill:#efeee9}.sub{fill:#9c9a93}.track{fill:#39393b}.seg{fill:#6d6d71}.acc{fill:#f2743f}
.hair{stroke:#38383a}.dim{stroke:#6d6d71}.s-sub{stroke:#9c9a93}.line-acc{stroke:#f2743f}.s-ink{stroke:#efeee9}.fade{stop-color:#f2743f}
.good-bg{fill:#3fbf6e;fill-opacity:.16}.good-t{fill:#74d496}.bad-bg{fill:#f0645a;fill-opacity:.18}.bad-t{fill:#f6958c}`,
  light: `.card{fill:#f4f3ef}.ink{fill:#1a1a19}.sub{fill:#6f6d67}.track{fill:#e4e2db}.seg{fill:#8e8a80}.acc{fill:#b8461c}
.hair{stroke:#e1dfd8}.dim{stroke:#8e8a80}.s-sub{stroke:#6f6d67}.line-acc{stroke:#b8461c}.s-ink{stroke:#1a1a19}.fade{stop-color:#b8461c}
.good-bg{fill:#2f9e5b;fill-opacity:.14}.good-t{fill:#17683a}.bad-bg{fill:#d6453a;fill-opacity:.13}.bad-t{fill:#b3352b}`,
} as const;

export type Appearance = keyof typeof THEMES;
let appearance: Appearance = "dark";

/** Draw every following image for Raycast's light or dark appearance (charts.ts sets it from Raycast). */
export function setAppearance(mode: Appearance) {
  appearance = mode;
}

/** Raycast's own window backgrounds, for the contrast test of the transparent images. */
export const RAYCAST_BACKGROUND = { dark: ["#1c1c1e", "#2a2a2c"], light: ["#ffffff", "#f2f2f2"] } as const;

/** Both palettes as hex, for the contrast test. */
export const PALETTE = {
  dark: {
    card: "#232324",
    ink: "#efeee9",
    sub: "#9c9a93",
    accent: "#f2743f",
    good: "#74d496",
    bad: "#f6958c",
    track: "#39393b",
    seg: "#6d6d71",
    goodBg: "#3fbf6e",
    badBg: "#f0645a",
  },
  light: {
    card: "#f4f3ef",
    ink: "#1a1a19",
    sub: "#6f6d67",
    accent: "#b8461c",
    good: "#17683a",
    bad: "#b3352b",
    track: "#e4e2db",
    seg: "#8e8a80",
    goodBg: "#2f9e5b",
    badBg: "#d6453a",
  },
} as const;

/** Average advance widths in em: Departure Mono (monospace, with the letter spacing) and the system sans. */
// Measured: Departure Mono advances about 0.63 em per glyph, plus the 0.06 em letter spacing.
const MONO_EM = 0.7;
const SANS_EM = 0.53;

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const n1 = (v: number) => Math.round(v * 10) / 10;

/** A problem tone: orange or red. Only these get the accent. */
export const problem = (t: Tone | undefined): t is "orange" | "red" => t === "orange" || t === "red";

export function svgDoc(width: number, height: number, title: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" data-appearance="${appearance}"><title>${esc(title)}</title><style>${BASE}\n${THEMES[appearance]}</style>${body}</svg>`;
}

// No cards: every image is transparent with hairlines only, on Raycast's own background.

type Anchor = "start" | "middle" | "end";

/** System sans text (titles, sublines, values). */
export function sans(
  x: number,
  y: number,
  s: string,
  size: number,
  cls = "ink",
  anchor: Anchor = "start",
  weight = 400,
): string {
  return `<text x="${n1(x)}" y="${n1(y)}" class="${cls}" font-size="${size}"${anchor !== "start" ? ` text-anchor="${anchor}"` : ""}${weight !== 400 ? ` font-weight="${weight}"` : ""}>${esc(s)}</text>`;
}

/** A mono label: small, uppercase, wide letter spacing, grey (or the accent). */
export function label(
  x: number,
  y: number,
  s: string,
  opts: { anchor?: Anchor; cls?: string; size?: number } = {},
): string {
  // Departure Mono is drawn on an 11 px grid: labels at 11 px stay crisp ("WI-FI", not "VI-FI").
  const size = opts.size ?? 11;
  // Uppercase throughout, units too ("37 MIN AGO", "+210 MS"): one casing per label, never mixed.
  const text = s.toUpperCase();
  return `<text x="${n1(x)}" y="${n1(y)}" class="lbl ${opts.cls ?? "sub"}" font-size="${size}"${opts.anchor && opts.anchor !== "start" ? ` text-anchor="${opts.anchor}"` : ""}>${esc(text)}</text>`;
}

/** "3.1 ms" → ["3.1", "ms"]; values without a known unit stay whole. */
function unitOf(v: string): [string, string | undefined] {
  const m = v.match(/^(.*?\d)\s?(ms|dBm|dB|Mbps|%|RPM|GHz|MHz|bytes|open|closing)$/);
  return m ? [m[1], m[2]] : [v, undefined];
}

/** A value with its small grey unit right after it, in one text element (no width guessing). */
export function valueUnit(
  x: number,
  y: number,
  value: string,
  size: number,
  cls: string,
  unit?: string,
  unitSize = 13,
): string {
  // A missing value is a grey dash without a unit, whatever the caller asked for.
  if (value === "–") return `<text x="${n1(x)}" y="${n1(y)}" class="sub" font-size="${size}">–</text>`;
  const u = unit ? `<tspan class="sub" font-size="${unitSize}" dx="${n1(size * 0.2)}">${esc(unit)}</tspan>` : "";
  return `<text x="${n1(x)}" y="${n1(y)}" class="${cls}" font-size="${size}">${esc(value)}${u}</text>`;
}

/** A small grey line icon in front of a mono label: the "breadcrumb" above a big number. */
export function iconLabel(
  x: number,
  y: number,
  s: string,
  kind: NodeKind | undefined,
  opts: { cls?: string; size?: number } = {},
): string {
  if (!kind) return label(x, y, s, opts);
  return icon(kind, x + 6, y - 4, opts.cls === "acc" ? "line-acc" : "s-sub", 0.55) + label(x + 17, y, s, opts);
}

const monoWidth = (s: string, size = 11) => s.length * size * MONO_EM;
const sansWidth = (s: string, size: number) => s.length * size * SANS_EM;

/** Truncates to roughly `max` characters with an ellipsis (SVG can't do it by itself). */
export function fit(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, Math.max(1, max - 1))}…` : s;
}

/**
 * Splits one word longer than `max` (an IPv6 address, a long host name) into pieces of at most `max`
 * characters, each ending after a ":", "." or "-" where one is close to the limit.
 */
function breakWord(word: string, max: number): string[] {
  const out: string[] = [];
  let rest = word;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const at = Math.max(head.lastIndexOf(":"), head.lastIndexOf("."), head.lastIndexOf("-"));
    const cut = at >= Math.floor(max / 2) ? at + 1 : max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

/** Splits text into lines of at most `max` characters, at spaces (a longer word is broken, never cut off). */
export function wrap(s: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of s.split(" ").flatMap((w) => (w.length > max ? breakWord(w, max) : [w]))) {
    if ((line + " " + word).trim().length > max && line) {
      out.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) out.push(line);
  return out;
}

/** A small round dot: the accent for a problem, grey otherwise. */
export function dot(cx: number, cy: number, tone: Tone | undefined, r = 4): string {
  return `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${r}" class="${problem(tone) ? "acc" : "sub"}"/>`;
}

/** A small mono chip, transparent with a hairline outline ("#3/10", "12 min AGO"); x is its start or end. */
export function chip(x: number, y: number, s: string, anchor: "start" | "end" = "start"): string {
  const w = monoWidth(s, 11) + 16;
  const left = anchor === "start" ? x : x - w;
  return `<rect x="${n1(left + 0.5)}" y="${n1(y - 13.5)}" width="${n1(w - 1)}" height="19" rx="9.5" fill="none" class="hair" stroke-width="1"/>${label(left + w / 2, y, s, { anchor: "middle", cls: "ink" })}`;
}

export type DeltaKind = "good" | "bad" | "flat";

/** The change pill: "▲ 12 ms vs usual", tinted green when better, red when worse, grey when flat. */
export function deltaPill(x: number, y: number, s: string, kind: DeltaKind, anchor: "start" | "end" = "start"): string {
  const size = 11;
  const w = sansWidth(s, size) + 16;
  const left = anchor === "start" ? x : x - w;
  const bg = kind === "good" ? "good-bg" : kind === "bad" ? "bad-bg" : "track";
  const fg = kind === "good" ? "good-t" : kind === "bad" ? "bad-t" : "ink";
  return `<rect x="${n1(left)}" y="${n1(y - 14)}" width="${n1(w)}" height="20" rx="10" class="${bg}"/>${sans(left + w / 2, y, s, size, fg, "middle", 500)}`;
}

/** Card header: a dot, the title in medium sans, one grey subline, an optional mono chip on the right. */
export function header(
  x: number,
  y: number,
  w: number,
  h: { tone?: Tone; title: string; sub?: string; chip?: string; titleSize?: number },
): { svg: string; height: number } {
  const size = h.titleSize ?? 15;
  const chipW = h.chip ? monoWidth(h.chip, 11) + 26 : 0;
  const lines = wrap(h.title, Math.floor((w - 22 - chipW) / (size * SANS_EM)));
  const parts = [dot(x + 5, y - size * 0.32, h.tone, 4.5)];
  lines.forEach((l, i) => parts.push(sans(x + 18, y + i * (size + 5), l, size, "ink", "start", 500)));
  let height = lines.length * (size + 5);
  if (h.sub) {
    const subLines = wrap(h.sub, Math.floor((w - 18) / (12.5 * SANS_EM)));
    subLines.forEach((l, i) => parts.push(sans(x + 18, y + height + 2 + i * 17, l, 12.5, "sub")));
    height += subLines.length * 17 + 2;
  }
  if (h.chip) parts.push(chip(x + w, y - 1, h.chip, "end"));
  return { svg: parts.join(""), height };
}

// ---- Line chart ----------------------------------------------------------------------------------------------

// ---- Segmented bar and stat row ---------------------------------------------------------------------------------

/**
 * A row of thin vertical segments: `filled(i)` true draws the segment in the accent, false in light grey,
 * "none" leaves a gap. With labels: a mono label on the left, a right text whose first part can be in the
 * accent ("66%" in "66% / 34% commodity").
 */
export function segBar(
  x: number,
  y: number,
  w: number,
  count: number,
  filled: (i: number) => boolean | "none" | "empty",
  opts: {
    label?: string;
    icon?: NodeKind;
    right?: string;
    rightAccent?: string;
    height?: number;
    /** The colour of unfilled segments: light grey by default; "seg" (3:1) where the empty state is data. */
    rest?: "track" | "seg";
    /** Unfilled segments as low bars at the bottom (a share of the height), so filled ones differ in shape too. */
    restShare?: number;
    /** The height of a filled segment as a share (0–1) of the full height; full by default. */
    level?: (i: number) => number;
    /** The class of filled segments: the accent (a problem) by default, ink for a good reading. */
    fill?: "acc" | "ink";
  } = {},
): string {
  const parts: string[] = [];
  const h = opts.height ?? 16;
  let top = y;
  if (opts.label || opts.right) {
    if (opts.label) parts.push(iconLabel(x, y, opts.label, opts.icon));
    if (opts.right) {
      // One text element: the accent part, a space, the rest (no width guessing).
      const acc = opts.rightAccent
        ? `<tspan class="${opts.fill ?? "acc"}">${esc(opts.rightAccent.toUpperCase())}</tspan> `
        : "";
      parts.push(
        `<text x="${n1(x + w)}" y="${n1(y)}" class="lbl sub" font-size="11" text-anchor="end">${acc}${esc(opts.right.toUpperCase())}</text>`,
      );
    }
    top = y + 10;
  }
  const gap = Math.max(2, Math.min(4, (w / count) * 0.35));
  const sw = (w - gap * (count - 1)) / count;
  for (let i = 0; i < count; i++) {
    const f = filled(i);
    if (f === "none") continue;
    if (f === "empty") {
      // No data yet: a dashed outline, so it never reads as "no loss".
      parts.push(
        `<rect x="${n1(x + i * (sw + gap) + 0.5)}" y="${n1(top + 0.5)}" width="${n1(Math.max(1, sw - 1))}" height="${h - 1}" rx="1.5" fill="none" class="s-sub" stroke-width="1" stroke-dasharray="2 2"/>`,
      );
      continue;
    }
    // A filled segment is full height; with restShare an unfilled one is a low bar, so colour isn't the only cue.
    const sh = !f
      ? opts.restShare
        ? Math.max(3, Math.round(h * opts.restShare))
        : h
      : opts.level
        ? Math.max(3, Math.round(h * Math.max(0, Math.min(1, opts.level(i)))))
        : h;
    parts.push(
      `<rect x="${n1(x + i * (sw + gap))}" y="${n1(top + h - sh)}" width="${n1(Math.max(1, sw))}" height="${sh}" rx="${n1(Math.min(1.5, sw / 2))}" class="${f ? (opts.fill ?? "acc") : (opts.rest ?? "track")}"/>`,
    );
  }
  return parts.join("");
}

export interface Stat {
  label: string;
  value: string;
  tone?: Tone;
}

export const STAT_ROW_H = 58;

/** Equal columns divided by hairlines, each a mono label and a sans value (accent only for a problem). */
function statRow(x: number, y: number, w: number, stats: Stat[], valueSize = 17): string {
  const cw = w / stats.length;
  const parts = [`<path d="M${n1(x)},${n1(y)}H${n1(x + w)}" class="hair" stroke-width="1"/>`];
  // One size for the whole row: shrink a step when any value is long, so the row never mixes sizes.
  const roomAt = (size: number) => Math.floor((cw - 16) / (size * SANS_EM));
  const rowSize = stats.some((s) => s.value.length > roomAt(valueSize)) ? Math.max(13, valueSize - 3) : valueSize;
  stats.forEach((s, i) => {
    const cx = x + i * cw + (i === 0 ? 0 : 14);
    // Dotted column dividers.
    if (i > 0)
      parts.push(
        `<path d="M${n1(x + i * cw)},${n1(y + 14)}V${n1(y + 54)}" class="dim" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="0.1 3.5"/>`,
      );
    parts.push(label(cx, y + 26, fit(s.label, Math.floor((cw - 16) / (11 * MONO_EM)))));
    const size = rowSize;
    const [v, u] = unitOf(fit(s.value, roomAt(size)));
    parts.push(valueUnit(cx, y + 49, v, size, problem(s.tone) ? "acc" : "ink", u, 11.5));
  });
  return parts.join("");
}

// ---- Icons -------------------------------------------------------------------------------------------------------

export type NodeKind =
  | "mac"
  | "wifi"
  | "ethernet"
  | "router"
  | "internet"
  | "dns"
  | "site"
  | "lock"
  | "globe"
  | "path"
  | "video"
  | "game"
  | "play"
  | "down"
  | "up"
  | "gauge"
  | "loss"
  | "clock"
  | "signal";

/** Line icons drawn around (cx, cy), about 22 px, in a stroke class. */
export function icon(kind: NodeKind, cx: number, cy: number, cls: string, scale = 1): string {
  const s = `fill="none" class="${cls}" stroke-width="${n1(1.4 / scale)}" stroke-linecap="round" stroke-linejoin="round"`;
  const g = (body: string) => `<g transform="translate(${n1(cx)},${n1(cy)}) scale(${scale})">${body}</g>`;
  switch (kind) {
    case "mac":
      return g(`<rect x="-9" y="-7" width="18" height="11" rx="1.5" ${s}/><path d="M-11,7H11" ${s}/>`);
    case "wifi":
      return g(`<path d="M-10,-2A14,14 0 0 1 10,-2M-6,2A8,8 0 0 1 6,2" ${s}/><circle cx="0" cy="6" r="1.2" ${s}/>`);
    case "ethernet":
      return g(`<path d="M-6,-8V-2H6V-8M-9,-2H9V6H-9Z M0,6V10" ${s}/>`);
    case "router":
      return g(`<rect x="-10" y="-1" width="20" height="8" rx="2" ${s}/><path d="M-6,-1L-8,-9M6,-1L8,-9" ${s}/>`);
    case "internet":
    case "site":
    case "globe":
      return g(`<circle cx="0" cy="0" r="9" ${s}/><ellipse cx="0" cy="0" rx="4" ry="9" ${s}/><path d="M-9,0H9" ${s}/>`);
    case "dns":
      return g(`<path d="M-8,-7H8M-8,0H8M-8,7H3" ${s}/>`);
    case "lock":
      return g(`<rect x="-7" y="-2" width="14" height="10" rx="2" ${s}/><path d="M-4,-2V-5A4,4 0 0 1 4,-5V-2" ${s}/>`);
    case "path":
      return g(`<path d="M-9,0H9M5,-4L9,0L5,4M-5,-4L-9,0L-5,4" ${s}/>`);
    case "video":
      return g(`<rect x="-9" y="-6" width="12" height="12" rx="2" ${s}/><path d="M3,-2L9,-5V5L3,2" ${s}/>`);
    case "game":
      return g(
        `<rect x="-10" y="-5" width="20" height="11" rx="5" ${s}/><path d="M-6,0H-2M-4,-2V2" ${s}/><circle cx="4" cy="0" r="1" ${s}/>`,
      );
    case "play":
      return g(`<path d="M-4,-7L7,0L-4,7Z" ${s}/>`);
    case "down":
      return g(`<path d="M0,-8V7M-6,1L0,7L6,1" ${s}/>`);
    case "up":
      return g(`<path d="M0,8V-7M-6,-1L0,-7L6,-1" ${s}/>`);
    case "gauge":
      return g(`<path d="M-9,5A9,9 0 1 1 9,5" ${s}/><path d="M0,3L5,-4" ${s}/>`);
    case "loss":
      return g(`<path d="M-9,0H-5M-1,0H1M5,0H9" ${s}/>`);
    case "clock":
      return g(`<circle cx="0" cy="0" r="8.5" ${s}/><path d="M0,-5V0L4,3" ${s}/>`);
    case "signal":
      return g(`<path d="M-8,7V3M-3,7V0M2,7V-3M7,7V-6" ${s}/>`);
  }
}

// ---- List rows -----------------------------------------------------------------------------------------------------

export interface ListRowSpec {
  icon: NodeKind;
  title: string;
  sub?: string;
  /** Mono status word on the right ("DONE", "MAY STUTTER"). */
  status?: string;
  /** 0-1: a thin bar under the status word. */
  progress?: number;
  /** The status word and bar in the accent (a problem or the thing in focus). */
  accent?: boolean;
}

export const LIST_ROW_H = 54;

const ROW_TITLE = 13.5;
const ROW_SUB = 12;

/** A row's lines: title and subline wrapped to the room left of the status (never cut), and its height. */
function rowLayout(w: number, r: ListRowSpec) {
  const statusW = r.status ? Math.max(monoWidth(r.status), r.progress !== undefined ? 72 : 0) : 0;
  const textW = w - 50 - statusW - 12;
  const title = wrap(r.title, Math.max(8, Math.floor(textW / (ROW_TITLE * SANS_EM))));
  const sub = r.sub ? wrap(r.sub, Math.max(8, Math.floor(textW / (ROW_SUB * SANS_EM)))) : [];
  // One title line and one subline: the classic 54 px row; every extra line adds its own height.
  const last = sub.length ? 24 + (title.length - 1) * 17 + 17 + (sub.length - 1) * 15 : 32 + (title.length - 1) * 17;
  return { statusW, title, sub, height: Math.max(LIST_ROW_H, last + 13) };
}

/** The height of one row as `listRow` draws it at width `w`. */
const listRowHeight = (w: number, r: ListRowSpec) => rowLayout(w, r).height;

/** The height of rows as `listRows` draws them at width `w`. */
export const listRowsHeight = (w: number, rows: ListRowSpec[]) => rows.reduce((h, r) => h + listRowHeight(w, r), 0);

/**
 * An icon in a small rounded-square outline, a sans title with a grey subline (both wrap, never cut), a mono
 * status over a thin bar. Transparent: hairlines only.
 */
function listRow(x: number, y: number, w: number, r: ListRowSpec): string {
  const { statusW, title, sub } = rowLayout(w, r);
  const parts = [
    `<rect x="${n1(x + 0.5)}" y="${n1(y + 9.5)}" width="35" height="35" rx="10" fill="none" class="hair" stroke-width="1"/>`,
    icon(r.icon, x + 18, y + 27, "s-ink", 0.8),
  ];
  const top = y + (sub.length ? 24 : 32);
  title.forEach((l, i) => parts.push(sans(x + 50, top + i * 17, l, ROW_TITLE, "ink", "start", 500)));
  sub.forEach((l, i) => parts.push(sans(x + 50, top + (title.length - 1) * 17 + 17 + i * 15, l, ROW_SUB, "sub")));
  if (r.status) {
    parts.push(
      label(x + w, y + (r.progress !== undefined ? 24 : 32), r.status, {
        anchor: "end",
        cls: r.accent ? "acc" : "sub",
      }),
    );
    if (r.progress !== undefined) {
      const p = Math.max(0, Math.min(1, r.progress));
      // Nothing yet (waiting, not checked, unknown): a dotted line, the kit's mark for "not measured".
      parts.push(
        p === 0
          ? `<path d="M${n1(x + w - statusW + 1)},${n1(y + 34.5)}H${n1(x + w - 1)}" class="dim" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="0.1 4"/>`
          : `<rect x="${n1(x + w - statusW)}" y="${n1(y + 33)}" width="${n1(statusW)}" height="3" rx="1.5" class="track"/>`,
      );
      if (p > 0)
        parts.push(
          `<rect x="${n1(x + w - statusW)}" y="${n1(y + 33)}" width="${n1(Math.max(3, statusW * p))}" height="3" rx="1.5" class="${r.accent ? "acc" : "sub"}"/>`,
        );
    }
  }
  return parts.join("");
}

/** Rows with hairline dividers. */
export function listRows(x: number, y: number, w: number, rows: ListRowSpec[]): string {
  let at = y;
  return rows
    .map((r, i) => {
      const svg =
        (i > 0 ? `<path d="M${n1(x + 50)},${n1(at)}H${n1(x + w)}" class="hair" stroke-width="1"/>` : "") +
        listRow(x, at, w, r);
      at += listRowHeight(w, r);
      return svg;
    })
    .join("");
}

/**
 * Rows as transparent images of at most `maxHeight` px each (a mono label with an icon over the first), so a
 * long list is never cropped by Raycast. The alt text of each image names its rows.
 */
export function listRowsSvgs(
  rows: ListRowSpec[],
  opts: { label?: string; icon?: NodeKind; width?: number; maxHeight?: number } = {},
): string[] {
  const width = opts.width ?? 460;
  const w = width - 16;
  const maxHeight = opts.maxHeight ?? 400;
  const out: string[] = [];
  let chunk: ListRowSpec[] = [];
  let h = 0;
  const head = () => (out.length === 0 && opts.label ? 26 : 4);
  const flush = () => {
    if (!chunk.length) return;
    const top = head();
    const title = `${out.length === 0 && opts.label ? `${opts.label}: ` : ""}${chunk.map((r) => `${r.title}: ${r.sub ? `${r.sub}, ` : ""}${r.status ?? ""}`).join("; ")}`;
    const lbl = out.length === 0 && opts.label ? iconLabel(8, 18, opts.label, opts.icon) : "";
    out.push(svgDoc(width, top + listRowsHeight(w, chunk) + 8, title, lbl + listRows(8, top, w, chunk)));
    chunk = [];
    h = 0;
  };
  for (const r of rows) {
    const rh = listRowHeight(w, r);
    if (chunk.length && head() + h + rh + 8 > maxHeight) flush();
    chunk.push(r);
    h += rh;
  }
  flush();
  return out;
}

// ---- Path diagram ------------------------------------------------------------------------------------------------

export interface PathNode {
  kind: NodeKind;
  label: string;
  value: string;
  tone: Tone;
}

export interface PathHighlight {
  /** Index of the node the problem is at. */
  node: number;
  /** "It's your provider". */
  label: string;
  tone: Tone;
}

const embedBody = (svg: string, x: number, y: number) => `<g transform="translate(${n1(x)},${n1(y)})">${svg}</g>`;

/**
 * The route a packet takes as quiet grey nodes and hairlines, with the key number under each node. Only the
 * problem node and the link into it are in the accent; a VPN tunnel is a dotted line with a mono label.
 * Drawn bare, to sit inside a card.
 */
export function pathBody(
  nodes: PathNode[],
  width: number,
  opts: { highlight?: PathHighlight | null; tunnel?: { from: number; label: string } | null } = {},
): { svg: string; height: number } {
  const h = opts.highlight;
  const r = 19;
  const margin = 34;
  const step = (width - 2 * margin) / Math.max(1, nodes.length - 1);
  const cx = (i: number) => margin + i * step;
  const cy = r + 2;
  const hot = (i: number) => Boolean(h && h.node === i && problem(h.tone));
  const parts: string[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const into = hot(i + 1);
    parts.push(
      // Quiet dotted links; the link into the problem node a dashed accent line.
      `<path d="M${n1(cx(i) + r + 6)},${cy}H${n1(cx(i + 1) - r - 6)}" class="${into ? "line-acc" : "dim"}" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="${into ? "4 4" : "0.1 4"}"/>`,
    );
  }
  let height = cy + r + 44;
  if (opts.tunnel) {
    const a = cx(opts.tunnel.from);
    const b = cx(opts.tunnel.from + 1);
    parts.push(
      `<path d="M${n1(a + r + 5)},${cy + 7}H${n1(b - r - 5)}" class="dim" stroke-width="1" stroke-dasharray="1 3"/>`,
    );
    parts.push(sans(width / 2, height + 14, `Traffic goes through ${opts.tunnel.label}`, 12.5, "sub", "middle"));
    height += 26;
  }
  nodes.forEach((node, i) => {
    const on = hot(i);
    parts.push(
      `<circle cx="${n1(cx(i))}" cy="${cy}" r="${r}" fill="none" class="${on ? "line-acc" : "dim"}" stroke-width="${on ? 1.5 : 1}"/>`,
    );
    if (on) parts.push(`<circle cx="${n1(cx(i))}" cy="${cy}" r="${r - 4}" class="acc" fill-opacity=".14"/>`);
    parts.push(icon(node.kind, cx(i), cy, on ? "line-acc" : "s-ink", 0.85));
    parts.push(label(cx(i), cy + r + 18, node.label, { anchor: "middle", cls: on ? "acc" : "sub", size: 11 }));
    const [v, u] = unitOf(fit(node.value, 15));
    parts.push(
      `<text x="${n1(cx(i))}" y="${cy + r + 36}" class="${on ? "acc" : v === "–" ? "sub" : "ink"}" font-size="12.5" text-anchor="middle">${esc(v)}${u ? `<tspan class="sub" font-size="10.5" dx="2.5">${esc(u)}</tspan>` : ""}</text>`,
    );
  });
  return { svg: parts.join(""), height };
}

export function svgSize(svg: string): { width: number; height: number } {
  const m = svg.match(/width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/);
  return { width: Number(m?.[1] ?? 0), height: Number(m?.[2] ?? 0) };
}

// ---- Verdict card ------------------------------------------------------------------------------------------------

export interface VerdictSpec {
  tone: Tone;
  headline: string;
  meaning: string;
  steps: string[];
  /** Mono chip on the right of the header. */
  chip?: string;
  path?: { nodes: PathNode[]; highlight?: PathHighlight | null; tunnel?: { from: number; label: string } | null };
  /** List rows under the path, with a mono label above them. */
  rows?: { label: string; items: ListRowSpec[] };
}

/** The verdict as one card: a header (dot, headline, one subline), the path, the steps as a quiet numbered list. */
export function verdictCard(v: VerdictSpec, width = 460): string {
  const pad = 22;
  const inner = width - 2 * pad;
  const parts: string[] = [];
  const head = header(pad, pad + 16, inner, {
    tone: v.tone,
    title: v.headline,
    sub: v.meaning,
    chip: v.chip,
    titleSize: 16,
  });
  parts.push(head.svg);
  let y = pad + 16 + head.height + 14;
  if (v.path) {
    parts.push(`<path d="M${pad},${y}H${width - pad}" class="hair" stroke-width="1"/>`);
    y += 20;
    const body = pathBody(v.path.nodes, inner, v.path);
    parts.push(embedBody(body.svg, pad, y));
    y += body.height + 4;
  }
  if (v.rows?.items.length) {
    parts.push(`<path d="M${pad},${y}H${width - pad}" class="hair" stroke-width="1"/>`);
    y += 28;
    parts.push(iconLabel(pad, y, v.rows.label, "globe"));
    y += 6;
    parts.push(listRows(pad, y, inner, v.rows.items));
    y += listRowsHeight(inner, v.rows.items) + 4;
  }
  if (v.steps.some((s) => s !== "Nothing to do.")) {
    parts.push(`<path d="M${pad},${y}H${width - pad}" class="hair" stroke-width="1"/>`);
    y += 28;
    parts.push(label(pad, y, "What to do"));
    y += 24;
    v.steps
      .filter((s) => s !== "Nothing to do.")
      .forEach((s, i) => {
        const lines = wrap(s, Math.floor((inner - 30) / (12.5 * SANS_EM)));
        parts.push(label(pad, y, String(i + 1).padStart(2, "0")));
        lines.forEach((l, k) => parts.push(sans(pad + 30, y + k * 17, l, 12.5, "ink")));
        y += lines.length * 17 + 9;
      });
    y -= 9;
  }
  const height = y + pad;
  const title = `${v.headline} ${v.meaning} ${v.steps.map((s, i) => `${i + 1}. ${s}`).join(" ")}`;
  return svgDoc(width, height, title, parts.join(""));
}

// ---- Bars (channel scan) ------------------------------------------------------------------------------------------

export interface BarSpec {
  label: string;
  value: number;
  /** In focus: your channel (outlined), the recommendation (accent fill), or both. */
  focus?: "you" | "best" | "both";
  caption?: string;
}

/** Thin vertical bars in light grey, the recommended channel in the accent, yours outlined; value on top. */
export function barsCard(
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  sub: string,
  bars: BarSpec[],
): string {
  const pad = 20;
  const parts = [iconLabel(x + pad, y + 30, title, "signal")];
  parts.push(label(x + w - pad, y + 30, sub, { anchor: "end" }));
  const plot = { x: x + pad, y: y + 74, w: w - 2 * pad, h: h - 74 - 36 };
  const max = Math.max(...bars.map((b) => b.value), 1);
  const slot = plot.w / Math.max(bars.length, 1);
  const bw = Math.max(5, Math.min(18, slot - 10));
  bars.forEach((b, i) => {
    const bx = plot.x + i * slot + (slot - bw) / 2;
    const bh = b.value > 0 ? Math.max(3, (b.value / max) * plot.h) : 2;
    const by = plot.y + plot.h - bh;
    const best = b.focus === "best" || b.focus === "both";
    const you = b.focus === "you" || b.focus === "both";
    parts.push(
      `<rect x="${n1(bx)}" y="${n1(by)}" width="${n1(bw)}" height="${n1(bh)}" rx="2" class="${best ? "acc" : "seg"}"/>`,
    );
    if (you)
      parts.push(
        `<rect x="${n1(bx - 3)}" y="${n1(by - 3)}" width="${n1(bw + 6)}" height="${n1(bh + 6)}" rx="4" fill="none" class="s-ink" stroke-width="1"/>`,
      );
    parts.push(sans(bx + bw / 2, by - 9, String(b.value), 12, "ink", "middle"));
    if (b.caption)
      parts.push(label(bx + bw / 2, by - 26, b.caption, { anchor: "middle", cls: best ? "acc" : "sub", size: 11 }));
    parts.push(label(bx + bw / 2, plot.y + plot.h + 20, b.label, { anchor: "middle", size: 11 }));
  });
  parts.push(`<path d="M${plot.x},${plot.y + plot.h}H${plot.x + plot.w}" class="hair" stroke-width="1"/>`);
  return parts.join("");
}

// ---- Radar --------------------------------------------------------------------------------------------------------

/** The radar: a big sans score, a segmented 0-100 bar (filled share in the accent), the trend, a stat row. */
export function scoreCard(score: number | null, trendText: string, stats: Stat[], width = 720): string {
  const s = score === null ? null : Math.max(0, Math.min(100, Math.round(score)));
  const pad = 24;
  const kind: DeltaKind = /better/i.test(trendText) ? "good" : /worse/i.test(trendText) ? "bad" : "flat";
  const inner = width - 2 * pad;
  const parts = [
    iconLabel(pad, pad + 12, "Signal score, 0 to 100", "signal"),
    sans(pad, pad + 76, s === null ? "–" : String(s), 56, s === null ? "sub" : "ink"),
    deltaPill(width - pad, pad + 58, trendText, kind, "end"),
    segBar(pad, pad + 100, inner, 50, (i) => (s === null ? false : i * 2 < s), { height: 22 }),
    statRow(pad, pad + 140, inner, stats),
  ];
  const h = pad + 140 + STAT_ROW_H + pad - 6;
  return svgDoc(
    width,
    h,
    `Signal score ${s ?? "not measured"}. ${trendText}. ${stats.map((x) => `${x.label} ${x.value}`).join(", ")}`,
    parts.join(""),
  );
}

// ---- Calm charts (layer panes and the Overview) ---------------------------------------------------------------

export interface Series {
  values: (number | null)[];
  /** Legend text ("Router"). */
  label?: string;
  /** Line style: the accent (in focus or a problem), ink, or grey; dashed or dotted for a second and third line. */
  cls?: "line-acc" | "s-ink" | "s-sub";
  dash?: string;
}

/** Points with a number: a line needs two. */
export const plotted = (values: (number | null)[]) => values.filter((v) => v !== null && Number.isFinite(v)).length;

export const COLLECTING = "Collecting…";

/**
 * Thin lines on a fixed scale, no fill and no card (it sits on Raycast's own background): hairline verticals,
 * the scale's top and bottom as mono labels in their own column on the right, a dotted threshold. Until a
 * series has two points, a short "Collecting…" label stands where the lines will be.
 */
export function seriesChart(
  x: number,
  y: number,
  w: number,
  h: number,
  series: Series[],
  range: [number, number],
  opts: { unit?: string; threshold?: number | null; scaleW?: number } = {},
): string {
  const scaleW = opts.scaleW ?? 58;
  const pw = w - scaleW;
  const [lo, hi] = range;
  const yy = (v: number) => y + h - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo || 1)) * h;
  const fmt = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v)}${opts.unit ? ` ${opts.unit}` : ""}`;
  const parts: string[] = [];
  for (let k = 0; k <= 6; k++) {
    const vx = x + (k / 6) * pw;
    parts.push(`<path d="M${n1(vx)},${n1(y)}V${n1(y + h)}" class="hair" stroke-width="1"/>`);
  }
  parts.push(`<path d="M${n1(x)},${n1(y + h)}H${n1(x + pw)}" class="hair" stroke-width="1"/>`);
  parts.push(label(x + w, y + 8, fmt(hi), { anchor: "end" }));
  parts.push(label(x + w, y + h, fmt(lo), { anchor: "end" }));
  const th = opts.threshold;
  if (th !== null && th !== undefined && th > lo && th < hi)
    parts.push(`<path d="M${n1(x)},${n1(yy(th))}H${n1(x + pw)}" class="dim" stroke-width="1" stroke-dasharray="1 3"/>`);
  if (!series.some((sr) => plotted(sr.values) >= 2)) {
    parts.push(label(x + pw / 2, y + h / 2 + 4, COLLECTING, { anchor: "middle" }));
    return parts.join("");
  }
  for (const sr of series) {
    const n = sr.values.length;
    const xx = (i: number) => x + (n <= 1 ? pw : (i / (n - 1)) * pw);
    const segs: [number, number][][] = [];
    let cur: [number, number][] = [];
    sr.values.forEach((v, i) => {
      if (v === null || !Number.isFinite(v)) {
        if (cur.length) segs.push(cur);
        cur = [];
      } else cur.push([xx(i), yy(v)]);
    });
    if (cur.length) segs.push(cur);
    const cls = sr.cls ?? "line-acc";
    for (const seg of segs) {
      if (seg.length < 2) continue;
      const d = seg.map(([px, py], i) => `${i ? "L" : "M"}${n1(px)},${n1(py)}`).join("");
      parts.push(
        `<path d="${d}" fill="none" class="${cls}" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"${sr.dash ? ` stroke-dasharray="${sr.dash}"` : ""}/>`,
      );
    }
    const last = segs.at(-1)?.at(-1);
    if (last)
      parts.push(
        `<circle cx="${n1(last[0])}" cy="${n1(last[1])}" r="3" class="${cls === "line-acc" ? "acc" : cls === "s-ink" ? "ink" : "sub"}"/>`,
      );
  }
  return parts.join("");
}

/** A legend: a short line sample per series and its label, right-aligned. */
function legend(xRight: number, y: number, series: Series[]): string {
  const parts: string[] = [];
  let x = xRight;
  for (const sr of [...series].reverse()) {
    if (!sr.label) continue;
    const text = sr.label.toUpperCase();
    x -= monoWidth(text);
    parts.push(label(x, y, text));
    x -= 22;
    parts.push(
      `<path d="M${n1(x)},${n1(y - 4)}H${n1(x + 16)}" fill="none" class="${sr.cls ?? "line-acc"}" stroke-width="1.75" stroke-linecap="round"${sr.dash ? ` stroke-dasharray="${sr.dash}"` : ""}/>`,
    );
    x -= 14;
  }
  return parts.join("");
}

export interface CalmChartSpec {
  /** Mono label ("SIGNAL, LAST 3 MINUTES"). */
  label: string;
  icon?: NodeKind;
  /** The line, oldest first (already a running median). */
  values: (number | null)[];
  /** The fixed y-scale. */
  range: [number, number];
  /** The unit for the scale labels ("ms", "dBm", "%"). */
  unit: string;
  /** Where good ends, as a dotted hairline. */
  threshold?: number | null;
}

export const CALM_CHART_H = 96;
/** The calm chart's plot width (for the pixel grid of `quantizeLine`). */
export const CALM_PLOT_W = 460 - 12 - 58;

/**
 * One calm chart for a layer pane, on a transparent background: a mono label, one accent line on a fixed
 * scale. No live numbers inside (they are native text below it), so the image changes only when the line moves.
 */
export function calmChartSvg(c: CalmChartSpec, outer = 460): string {
  const margin = 6;
  const width = outer - 2 * margin;
  const top = 26;
  const h = CALM_CHART_H;
  const parts = [
    iconLabel(0, 14, c.label, c.icon),
    seriesChart(0, top, width, h, [{ values: c.values }], c.range, { unit: c.unit, threshold: c.threshold ?? null }),
  ];
  const fmt = (v: number) => `${v < 0 ? "−" : ""}${Math.abs(v)}`;
  return svgDoc(
    outer,
    top + h + 6,
    `${c.label}: chart on a fixed scale from ${fmt(c.range[0])} to ${fmt(c.range[1])} ${c.unit}`,
    embedBody(parts.join(""), margin, 0),
  );
}

// ---- Overview ---------------------------------------------------------------------------------------------------

export interface Tile {
  label: string;
  value: string;
  unit?: string;
  /** A word under the value ("Strong", "Run a test"). */
  word?: string;
  /** In the accent: this reading limits you (the word). */
  focus?: boolean;
  /** The number in the accent: the number itself is out of range. Defaults to `focus`. */
  valueFocus?: boolean;
}

/** One at-a-glance row: a metric, its calm value, and a mini trend on a fixed scale. */
export interface GlanceRow {
  /** The layer it belongs to ("Wi-Fi", "Router", "Internet", "DNS"). */
  group: string;
  label: string;
  value: string;
  values: (number | null)[];
  range: [number, number];
  /** In the accent: this reading limits you. */
  focus?: boolean;
}

export const GLANCE_ROW_H = 24;
export const SPARK_W = 120;

/** A mini trend: one thin line on a fixed scale; a dotted baseline until there are two points. */
export function sparkline(
  x: number,
  y: number,
  w: number,
  h: number,
  values: (number | null)[],
  range: [number, number],
  cls: "line-acc" | "s-ink" | "s-sub" = "s-sub",
): string {
  if (plotted(values) < 2)
    return `<path d="M${n1(x)},${n1(y + h)}H${n1(x + w)}" class="dim" stroke-width="1" stroke-dasharray="1 3"/>`;
  const [lo, hi] = range;
  const n = values.length;
  const yy = (v: number) => y + h - ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo || 1)) * h;
  const pts: string[] = [];
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) return;
    pts.push(`${pts.length ? "L" : "M"}${n1(x + (n <= 1 ? w : (i / (n - 1)) * w))},${n1(yy(v))}`);
  });
  return `<path d="${pts.join("")}" fill="none" class="${cls}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`;
}

export interface OverviewSpec {
  tone: Tone;
  headline: string;
  meaning: string;
  tiles: Tile[];
  /** Every key metric, grouped by layer, in packet order. */
  rows: GlanceRow[];
  traffic: { series: Series[]; range: [number, number]; title: string; now: string };
  path: { nodes: PathNode[]; highlight?: PathHighlight | null; tunnel?: { from: number; label: string } | null };
  activities: ListRowSpec[];
}

export const OVERVIEW_W = 460;

/** One stacked image of the Overview. */
export interface OverviewPart {
  /** "head", "rows-1", "rows-2", "traffic", "path", "activities". */
  id: string;
  svg: string;
  alt: string;
}

const OV_MARGIN = 10;

/** One part: transparent, a small margin on both sides so mono labels at the edges are never cut. */
function part(id: string, outer: number, height: number, body: string, alt: string): OverviewPart {
  return { id, alt, svg: svgDoc(outer, height, alt, embedBody(body, OV_MARGIN, 0)) };
}

/** The verdict in large text with one line of why, and the five big-number tiles. */
function overviewHead(o: OverviewSpec, outer: number): OverviewPart {
  const width = outer - 2 * OV_MARGIN;
  const parts: string[] = [];
  let y = 24;
  const lines = wrap(o.headline, Math.floor((width - 24) / (22 * SANS_EM)));
  parts.push(dot(7, y - 7, o.tone, 5));
  lines.forEach((l, i) => parts.push(sans(22, y + i * 28, l, 22, "ink", "start", 500)));
  y += (lines.length - 1) * 28 + 24;
  for (const l of wrap(o.meaning, Math.floor((width - 22) / (13.5 * SANS_EM)))) {
    parts.push(sans(22, y, l, 13.5, "sub"));
    y += 19;
  }
  y += 14;
  // Tiles: equal columns, a mono label, a big number with its unit, a word under it (short words: no cut).
  const cw = width / o.tiles.length;
  o.tiles.forEach((t, i) => {
    const x = i * cw + (i ? 12 : 0);
    if (i)
      parts.push(
        `<path d="M${n1(i * cw)},${n1(y - 4)}V${n1(y + 64)}" class="dim" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="0.1 3.5"/>`,
      );
    parts.push(label(x, y + 8, t.label));
    const size = t.value.length > 4 ? 18 : 24;
    parts.push(
      valueUnit(
        x,
        y + 40,
        t.value,
        size,
        (t.valueFocus ?? t.focus) ? "acc" : "ink",
        t.value === "–" ? undefined : t.unit,
        11,
      ),
    );
    if (t.word) parts.push(sans(x, y + 60, t.word, 12, t.focus ? "acc" : "sub"));
  });
  y += 76;
  const alt = `${o.headline} ${o.meaning} ${o.tiles.map((t) => `${t.label} ${t.value}${t.unit && t.value !== "–" ? ` ${t.unit}` : ""}${t.word ? ` (${t.word})` : ""}`).join(", ")}.`;
  return part("head", outer, y, parts.join(""), alt);
}

/** At a glance: a group label, then one row per metric (label, value in a fixed column, mini trend). */
function glancePart(id: string, rows: GlanceRow[], outer: number): OverviewPart {
  const width = outer - 2 * OV_MARGIN;
  const parts: string[] = [];
  let y = 0;
  let group = "";
  for (const row of rows) {
    if (row.group !== group) {
      group = row.group;
      parts.push(`<path d="M0,${n1(y + 1)}H${width}" class="hair" stroke-width="1"/>`);
      y += 22;
      parts.push(label(0, y, group));
      y += 6;
    }
    const mid = y + GLANCE_ROW_H / 2 + 4;
    parts.push(sans(0, mid, row.label, 13, "sub"));
    // Tabular figures, right-aligned in a fixed column: digits never shift as they change.
    const [v, u] = unitOf(row.value);
    parts.push(
      `<text x="${n1(width - SPARK_W - 16)}" y="${n1(mid)}" class="${row.focus ? "acc" : v === "–" ? "sub" : "ink"}" font-size="13.5" text-anchor="end">${esc(v)}${u ? `<tspan class="sub" font-size="11" dx="3">${esc(u)}</tspan>` : ""}</text>`,
    );
    parts.push(
      sparkline(
        width - SPARK_W,
        y + 5,
        SPARK_W,
        GLANCE_ROW_H - 10,
        row.values,
        row.range,
        row.focus ? "line-acc" : "s-sub",
      ),
    );
    y += GLANCE_ROW_H;
  }
  const alt = rows.map((r) => `${r.group} ${r.label} ${r.value}`).join(", ");
  return part(id, outer, y + 6, parts.join(""), alt);
}

/**
 * The Overview as a stack of modest, transparent images (Raycast crops or scales a very tall one): the verdict
 * with the tiles; the at-a-glance rows, two layers per image; this Mac's traffic; the path; the activities.
 */
export function overviewParts(o: OverviewSpec, outer = OVERVIEW_W): OverviewPart[] {
  const width = outer - 2 * OV_MARGIN;
  const out: OverviewPart[] = [overviewHead(o, outer)];
  const groups = [...new Set(o.rows.map((r) => r.group))];
  for (let g = 0; g < groups.length; g += 2) {
    const pick = groups.slice(g, g + 2);
    out.push(
      glancePart(
        `rows-${g / 2 + 1}`,
        o.rows.filter((r) => pick.includes(r.group)),
        outer,
      ),
    );
  }
  // This Mac's traffic right now.
  {
    const parts: string[] = [`<path d="M0,1H${width}" class="hair" stroke-width="1"/>`];
    let y = 24;
    parts.push(iconLabel(0, y, o.traffic.title, "down"));
    parts.push(label(width, y, o.traffic.now, { anchor: "end" }));
    parts.push(legend(width, y + 24, o.traffic.series));
    y += 34;
    parts.push(seriesChart(0, y, width, 70, o.traffic.series, o.traffic.range, { unit: "Mbps", scaleW: 74 }));
    y += 80;
    out.push(part("traffic", outer, y, parts.join(""), `${o.traffic.title}: ${o.traffic.now}`));
  }
  // The path.
  {
    const body = pathBody(o.path.nodes, width, o.path);
    const parts = [`<path d="M0,1H${width}" class="hair" stroke-width="1"/>`, embedBody(body.svg, 0, 20)];
    const alt = `Path: ${o.path.nodes.map((n) => `${n.label} ${n.value}`).join(", then ")}${o.path.highlight ? ` (${o.path.highlight.label})` : ""}`;
    out.push(part("path", outer, body.height + 26, parts.join(""), alt));
  }
  // The four activities.
  if (o.activities.length) {
    const parts = [`<path d="M0,1H${width}" class="hair" stroke-width="1"/>`, listRows(0, 4, width, o.activities)];
    const alt = o.activities.map((a) => `${a.title}: ${a.status}`).join(", ");
    out.push(part("activities", outer, listRowsHeight(width, o.activities) + 10, parts.join(""), alt));
  }
  return out;
}

// ---- Facts card (every pane's plain facts) ---------------------------------------------------------------

export interface Fact {
  label: string;
  value: string;
  /** In the accent: this fact is what limits you (a clearly freer channel, a problem reading). */
  focus?: boolean;
}

const FACT_VALUE = 15;
const FACT_LINE = 19;

interface FactRow {
  facts: Fact[];
  /** Value lines per fact (wrapped, never cut). */
  lines: string[][];
  height: number;
}

/** Lays facts out in rows of two; a fact too long for half the width takes a whole row and wraps. */
function factRows(facts: Fact[], width: number): FactRow[] {
  const half = width / 2 - 18;
  const fits = (f: Fact, w: number) => monoWidth(f.label.toUpperCase()) <= w && sansWidth(f.value, FACT_VALUE) <= w;
  const rows: FactRow[] = [];
  let pending: Fact | null = null;
  const push = (fs: Fact[], w: number) => {
    const lines = fs.map((f) => wrap(f.value, Math.max(8, Math.floor(w / (FACT_VALUE * SANS_EM)))));
    const n = Math.max(...lines.map((l) => l.length));
    rows.push({ facts: fs, lines, height: 36 + n * FACT_LINE });
  };
  for (const f of facts) {
    if (!fits(f, half)) {
      if (pending) push([pending], half);
      pending = null;
      push([f], width - 4);
    } else if (pending) {
      push([pending, f], half);
      pending = null;
    } else pending = f;
  }
  if (pending) push([pending], half);
  return rows;
}

/**
 * Plain facts as tiles in the Overview's language, transparent: a mono uppercase label over a sans value, two
 * columns with a dotted divider, hairlines between rows. Long values wrap (nothing is cut); the facts are split
 * into several images so none is taller than `maxHeight`.
 */
export function factsSvgs(
  title: string,
  facts: Fact[],
  outer = OVERVIEW_W,
  maxHeight = 400,
  kind: NodeKind = "path",
): string[] {
  const margin = 10;
  const width = outer - 2 * margin;
  const cw = width / 2;
  const rows = factRows(facts, width);
  const out: string[] = [];
  let parts: string[] = [];
  let shown: Fact[] = [];
  let y = 0;
  const start = (first: boolean) => {
    parts = first ? [iconLabel(0, 16, title, kind)] : [];
    shown = [];
    y = first ? 26 : 4;
  };
  const flush = () => {
    if (!shown.length) return;
    out.push(
      svgDoc(
        outer,
        y + 6,
        `${title}: ${shown.map((f) => `${f.label} ${f.value}`).join(", ")}`,
        embedBody(parts.join(""), margin, 0),
      ),
    );
  };
  start(true);
  for (const row of rows) {
    if (y + row.height > maxHeight - 6 && shown.length) {
      flush();
      start(false);
    }
    parts.push(`<path d="M0,${n1(y + 1)}H${width}" class="hair" stroke-width="1"/>`);
    row.facts.forEach((f, i) => {
      const x = i * cw + (i ? 14 : 0);
      if (i)
        parts.push(
          `<path d="M${n1(i * cw)},${n1(y + 10)}V${n1(y + row.height - 6)}" class="dim" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="0.1 3.5"/>`,
        );
      parts.push(label(x, y + 20, f.label));
      row.lines[i].forEach((l, k) =>
        parts.push(sans(x, y + 40 + k * FACT_LINE, l, FACT_VALUE, f.focus ? "acc" : f.value === "–" ? "sub" : "ink")),
      );
      shown.push(f);
    });
    y += row.height;
  }
  flush();
  return out;
}

// ---- Gauge (speed test) -------------------------------------------------------------------------------------

/** Where a speed sits on a gauge from 1 to 1000 Mbps (log scale: 10 Mbps is a third, 100 two thirds). */
export function gaugeShare(mbps: number | null): number {
  if (mbps === null || mbps <= 1) return 0;
  return Math.max(0, Math.min(1, Math.log10(mbps) / 3));
}

/**
 * A half-circle gauge: a light track, the filled share in the accent (in focus) or ink, the value in the
 * middle in tabular figures with its unit, a mono label under it.
 */
export function gauge(
  cx: number,
  cy: number,
  r: number,
  share: number,
  value: string,
  unit: string,
  text: string,
  focus: boolean,
): string {
  const a0 = Math.PI;
  const p = (a: number) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const arc = (from: number, to: number) => {
    const [x1, y1] = p(from);
    const [x2, y2] = p(to);
    return `M${n1(x1)},${n1(y1)}A${r},${r} 0 0 1 ${n1(x2)},${n1(y2)}`;
  };
  const s = Math.max(0, Math.min(1, share));
  const parts = [`<path d="${arc(a0, 0)}" fill="none" class="hair" stroke-width="8" stroke-linecap="round"/>`];
  if (s > 0)
    parts.push(
      `<path d="${arc(a0, a0 - Math.PI * s)}" fill="none" class="${focus ? "line-acc" : "s-ink"}" stroke-width="8" stroke-linecap="round"/>`,
    );
  // Centred as one text element (value and unit), tabular figures: the digits don't dance as they change.
  parts.push(
    value === "–"
      ? `<text x="${n1(cx)}" y="${n1(cy - 6)}" class="sub" font-size="30" text-anchor="middle">–</text>`
      : `<text x="${n1(cx)}" y="${n1(cy - 6)}" class="ink" font-size="30" text-anchor="middle">${esc(value)}<tspan class="sub" font-size="12" dx="4">${esc(unit)}</tspan></text>`,
  );
  parts.push(label(cx, cy + 22, text, { anchor: "middle", cls: focus ? "acc" : "sub" }));
  return parts.join("");
}
