// Pure SVG drawings for Raycast's markdown, in Inkdot, Mint's house style:
// light ink on the theme's ground, fine dots as the only ornament, thin large
// numerals, small monospaced captions, a colour only ever on a dot. Nothing is
// imported, so the tests and a browser render exactly what Raycast shows;
// sizes are written by the formatter the caller passes.

export type ByteFormatter = (bytes: number) => string;

export type Appearance = "light" | "dark";

/** The Disk page's four groups, in the app's own fixed colours. */
export const GROUPS = [
  { key: "optimizable", title: "Optimizable", color: "#3DDC84" },
  { key: "safeToClean", title: "Safe to clean", color: "#62A3FF" },
  { key: "yours", title: "Yours", color: "#F5BD45" },
  { key: "keep", title: "Keep", color: "#8E8E93" },
] as const;

export type GroupKey = (typeof GROUPS)[number]["key"];
export type GroupBytes = Record<GroupKey, number>;

/**
 * Ink on Raycast's ground (MintInk, language.md §1): dark is white ink, light
 * is the "paper" variant in black ink. One warn colour, only for a limit; the
 * accent is Mint itself, at full strength or not at all.
 */
type Palette = {
  primary: string;
  secondary: string;
  tertiary: string;
  faint: string;
  /** A dot that is not lit (`MintInk.Alpha.unlit`). */
  unlit: string;
  /** Keep's dot: ink at 0.48 (language.md §2). */
  keep: string;
  /** A halftone column under its top dot (IslandHalftoneTrend's 0.26). */
  column: string;
  surface: string;
  hairline: string;
  accent: string;
  warn: string;
  /** The primary action is the page's one inversion: its fill, and the ink on it. */
  inverse: string;
  onInverse: (alpha: number) => string;
};

export function palette(appearance: Appearance): Palette {
  const ink = (alpha: number) => (appearance === "light" ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`);
  return appearance === "light"
    ? {
        primary: ink(0.9),
        secondary: ink(0.6),
        tertiary: ink(0.46),
        faint: ink(0.2),
        unlit: ink(0.12),
        keep: ink(0.48),
        column: ink(0.24),
        surface: ink(0.035),
        hairline: ink(0.1),
        accent: "#336E00",
        warn: "#B86A10",
        inverse: "#161616",
        onInverse: (alpha) => `rgba(255,255,255,${alpha})`,
      }
    : {
        primary: ink(0.94),
        secondary: ink(0.62),
        tertiary: ink(0.42),
        faint: ink(0.22),
        unlit: ink(0.14),
        keep: ink(0.48),
        column: ink(0.26),
        surface: ink(0.045),
        hairline: ink(0.08),
        accent: "#BDFE3A",
        warn: "#FFB561",
        inverse: "#F2F2EF",
        onInverse: (alpha) => `rgba(0,0,0,${alpha})`,
      };
}

/** Mint's accent, bright on dark and deep on light (the website's pair). */
export function accent(appearance: Appearance): string {
  return palette(appearance).accent;
}

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif";
const MONO = "ui-monospace, 'SF Mono', Menlo, monospace";

export function escapeXML(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** A markdown image Raycast draws at the given size. The alt text can be a folder or app name, so it is escaped. */
export function markdownImage(svg: string, width: number, height: number, alt = ""): string {
  const data = Buffer.from(svg, "utf8").toString("base64");
  const label = alt.replace(/[\\[\]]/g, "\\$&").replace(/[\r\n]+/g, " ");
  return `![${label}](data:image/svg+xml;base64,${data}?raycast-width=${width}&raycast-height=${height})`;
}

function svgOpen(width: number, height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">`;
}

// Advance widths of SF Pro Text (regular, tabular digits) in em, for ASCII 32…126,
// measured with AppKit at 13 pt. Raycast draws these SVGs with -apple-system,
// so a label is cut by the room it really takes, never by its character count:
// "Codex runtime cache (~/.cache/cod…" is 34 characters and 233 pt at 13.5,
// wider than the column it was given (2026-09-30 screenshot).
const ASCII_EM = [
  0.275, 0.305, 0.472, 0.624, 0.624, 0.919, 0.706, 0.291, 0.376, 0.376, 0.466, 0.624, 0.291, 0.466, 0.291, 0.299, 0.624,
  0.624, 0.624, 0.624, 0.624, 0.624, 0.624, 0.624, 0.624, 0.624, 0.291, 0.291, 0.624, 0.624, 0.624, 0.507, 0.912, 0.668,
  0.651, 0.71, 0.721, 0.59, 0.566, 0.741, 0.736, 0.262, 0.532, 0.653, 0.562, 0.868, 0.736, 0.766, 0.629, 0.766, 0.647,
  0.631, 0.628, 0.731, 0.668, 0.962, 0.673, 0.649, 0.656, 0.376, 0.299, 0.376, 0.624, 0.578, 0.494, 0.546, 0.608, 0.554,
  0.608, 0.565, 0.356, 0.604, 0.583, 0.241, 0.241, 0.537, 0.247, 0.864, 0.578, 0.585, 0.604, 0.604, 0.375, 0.518, 0.357,
  0.578, 0.536, 0.769, 0.519, 0.537, 0.533, 0.376, 0.253, 0.376, 0.624,
];
const OTHER_EM: Record<string, number> = {
  "—": 0.868,
  "–": 0.624,
  "…": 0.799,
  "·": 0.291,
  "’": 0.291,
  "→": 0.9,
  "−": 0.624,
};

/** How wide `value` is drawn at `size` pt; a little generous, so a cut label never touches its neighbour. */
export function textWidth(value: string, size: number, weight = 400): number {
  let em = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 32 && code <= 126) em += ASCII_EM[code - 32];
    else if (OTHER_EM[char] !== undefined) em += OTHER_EM[char];
    else if (code >= 0x2e80) em += 1;
    else em += 0.65;
  }
  const heavier = weight >= 600 ? 1.07 : weight > 400 ? 1.035 : 1;
  return em * size * heavier * 1.03;
}

/** `value` cut to fit `room` pt at `size`, ending in "…" when it was cut. */
export function fitText(value: string, room: number, size: number, weight = 400): string {
  if (textWidth(value, size, weight) <= room) return value;
  const chars = [...value];
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (textWidth(`${chars.slice(0, mid).join("").trimEnd()}…`, size, weight) <= room) low = mid;
    else high = mid - 1;
  }
  const kept = chars
    .slice(0, Math.max(1, low))
    .join("")
    .replace(/[\s—–·,(/-]+$/u, "");
  return `${kept || chars[0]}…`;
}

/** How wide `value` is in the monospaced caption face: every glyph 0.61 em. */
export function monoWidth(value: string, size: number): number {
  return [...value].length * 0.61 * size;
}

type TextOptions = { weight?: number; anchor?: "start" | "middle" | "end"; mono?: boolean };

function text(x: number, y: number, value: string, fill: string, size: number, options: TextOptions = {}) {
  const weight = options.weight ? ` font-weight="${options.weight}"` : "";
  const anchor = options.anchor && options.anchor !== "start" ? ` text-anchor="${options.anchor}"` : "";
  const family = options.mono ? ` font-family="${MONO}"` : "";
  return `<text x="${round(x)}" y="${round(y)}" fill="${fill}" font-size="${size}"${weight}${anchor}${family} style="font-variant-numeric: tabular-nums">${escapeXML(value)}</text>`;
}

/** A monospaced caption, 10.5 pt, the way Inkdot writes metadata. */
function caption(x: number, y: number, value: string, fill: string, anchor: TextOptions["anchor"] = "start") {
  return text(x, y, value, fill, 10.5, { mono: true, anchor });
}

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * The number that matters, large and light, its unit small beside it:
 * "10.9 GB" is 10.9 at `size` and "GB" at 13 pt in tertiary ink. Words with
 * no leading number ("None", "Tidy") and a percentage ("42%", as Mint writes
 * one) are set whole at the same weight.
 */
function hero(x: number, y: number, value: string, p: Palette, size = 30): string {
  const match = /^\d+%$/.test(value) ? null : value.match(/^([~+−-]?[\d.,]+)\s*(.*)$/u);
  if (!match) return text(x, y, value, p.primary, size, { weight: 300 });
  const [, number, unit] = match;
  const unitX = x + textWidth(number, size, 300) * 0.93 + 5;
  return `${text(x, y, number, p.primary, size, { weight: 300 })}${unit ? text(unitX, y, unit, p.tertiary, 13) : ""}`;
}

// ---------------------------------------------------------------------------
// Dots: the meter, the orb and the halftone trend. Inkdot's three pictures.
// ---------------------------------------------------------------------------

/** MintDotMeter's geometry: 3.4 pt dots, 2.4 pt apart. */
export const DOT = 3.4;
const DOT_GAP = 2.4;
const DOT_STEP = DOT + DOT_GAP;
/** A bucket's lit dot is its colour at 0.85 (MintDotMeter.litOpacity). */
const LIT_OPACITY = 0.85;

/** As many dots as fit in `width`. */
export function dotsThatFit(width: number): number {
  return width >= DOT ? Math.floor((width + DOT_GAP) / DOT_STEP) : 0;
}

/**
 * Dots per part, in proportion (largest remainder), together exactly
 * `total`; a part with any bytes keeps at least `minimum` (MintOrbColors.counts
 * with MintDotMeter.allocate's floor).
 */
export function allocateDots(weights: number[], total: number, minimum = 0): number[] {
  const clean = weights.map((weight) => (Number.isFinite(weight) && weight > 0 ? weight : 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (!(total > 0) || !(sum > 0)) return clean.map(() => 0);
  const floors = clean.map((weight) => (weight > 0 ? minimum : 0));
  const rest = total - floors.reduce((a, b) => a + b, 0);
  if (rest < 0) return clean.map((weight, index) => (weight > 0 && index < total ? 1 : 0));
  const exact = clean.map((weight) => (weight / sum) * rest);
  const counts = exact.map((value) => Math.floor(value));
  const order = exact
    .map((value, index) => ({ index, remainder: value - counts[index] }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order.slice(0, rest - counts.reduce((a, b) => a + b, 0))) counts[index] += 1;
  return counts.map((count, index) => count + floors[index]);
}

/**
 * A resource card's bar, split as its legend is: dots per legend row (the
 * groups scaled into what is used, so free space stays the free space Mint
 * states), then the free dots, together exactly `count`. A row with any bytes
 * keeps at least one dot. With no group above zero nothing is lit.
 */
export function cardMeterDots(
  legend: LegendRow[],
  usedBytes: number,
  totalBytes: number,
  count: number,
): { counts: number[]; free: number } {
  const rows = legend.filter((row) => !row.free);
  const weights = rows.map((row) => (Number.isFinite(row.bytes) && (row.bytes ?? 0) > 0 ? (row.bytes as number) : 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(count > 0)) return { counts: rows.map(() => 0), free: 0 };
  if (!(sum > 0)) return { counts: rows.map(() => 0), free: count };
  const total = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : sum;
  const used = Number.isFinite(usedBytes) && usedBytes > 0 ? Math.min(usedBytes, total) : Math.min(sum, total);
  const scaled = weights.map((weight) => (weight / sum) * used);
  const weightsWithFree = [...scaled, Math.max(0, total - used)];
  // In proportion first, then a part with bytes and no dot takes one from the
  // largest part, so a floor never skews the shares of the rest.
  const all = allocateDots(weightsWithFree, count);
  weightsWithFree.forEach((weight, index) => {
    if (weight <= 0 || all[index] > 0) return;
    const largest = all.indexOf(Math.max(...all));
    if (all[largest] > 1) {
      all[largest] -= 1;
      all[index] = 1;
    }
  });
  return { counts: all.slice(0, rows.length), free: all[rows.length] };
}

/** A row of dots from (x, y), the y their centre; `colors[i]` null is an unlit dot. */
function dotRow(x: number, y: number, colors: Array<{ fill: string; opacity?: number } | null>, p: Palette): string {
  return colors
    .map((dot, index) => {
      const cx = x + DOT / 2 + index * DOT_STEP;
      const fill = dot ? dot.fill : p.unlit;
      const opacity = dot?.opacity !== undefined && dot.opacity < 1 ? ` fill-opacity="${dot.opacity}"` : "";
      return `<circle cx="${round(cx)}" cy="${round(y)}" r="${DOT / 2}" fill="${fill}"${opacity}/>`;
    })
    .join("");
}

export type MeterPart = { bytes: number; color: string };

/**
 * One continuous row of dots, each part lit in its colour at its share of
 * `total` (or of the parts when no total), the rest unlit. Returns the SVG
 * and where each part's first dot sits, for its caption.
 */
function dotMeter(x: number, y: number, width: number, parts: MeterPart[], p: Palette, total?: number) {
  const count = dotsThatFit(width);
  const sum = parts.reduce((s, part) => s + Math.max(0, part.bytes), 0);
  const whole = total !== undefined && total > sum ? total : sum;
  const weights = [...parts.map((part) => part.bytes), Math.max(0, whole - sum)];
  const counts = allocateDots(weights, count, 1);
  const colors: Array<{ fill: string; opacity?: number } | null> = [];
  const starts: number[] = [];
  parts.forEach((part, index) => {
    starts.push(colors.length);
    for (let i = 0; i < counts[index]; i += 1) colors.push({ fill: part.color, opacity: dotOpacity(part.color, p) });
  });
  while (colors.length < count) colors.push(null);
  return { svg: dotRow(x, y, colors, p), starts: starts.map((start) => x + start * DOT_STEP), count };
}

/** Ink and the accent are drawn as they are; a bucket colour is a dot at 0.85. */
function dotOpacity(color: string, p: Palette): number | undefined {
  return color.startsWith("#") && color !== p.accent && color !== p.warn ? LIT_OPACITY : undefined;
}

/**
 * Mint's planet as a still frame (MintOrbView.project): a Fibonacci sphere
 * tilted 22°, depth drawn as size, never a fainter colour; the back half
 * hidden. `turn` is the sphere's angle: a caller that is working turns it.
 */
export function orbSVG(
  cx: number,
  cy: number,
  diameter: number,
  count: number,
  color: string,
  turn = 0.6,
  /** The nearest dot's size; by default the app's, for its small planets. */
  dot = diameter <= 12 ? 1.4 : diameter <= 16 ? 1.6 : diameter <= 22 ? 1.8 : 2.2,
): string {
  const tilt = (22 * Math.PI) / 180;
  const radius = diameter / 2 - dot * 0.7;
  const dots: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const yUnit = 1 - (2 * (index + 0.5)) / count;
    const ring = Math.sqrt(Math.max(0, 1 - yUnit * yUnit)) * radius;
    const u = index * Math.PI * (3 - Math.sqrt(5)) + turn;
    const x = ring * Math.sin(u);
    const z = ring * Math.cos(u);
    const screenY = radius * yUnit * Math.cos(tilt) - z * Math.sin(tilt);
    const depth = ((radius * yUnit * Math.sin(tilt) + z * Math.cos(tilt)) / radius + 1) / 2;
    const scale = depth <= 0.5 ? 0 : Math.pow((depth - 0.5) * 2, 0.45);
    if (scale < 0.05) continue;
    dots.push(
      `<circle cx="${round(cx + x)}" cy="${round(cy - screenY)}" r="${round((dot / 2) * scale * 100) / 100}" fill="${color}"/>`,
    );
  }
  return dots.join("");
}

/**
 * The island's halftone trend (IslandHalftoneTrend): one column of dots per
 * moment, lit up to the value, its top dot bright and the column under it dim.
 * `values[i]` null is a moment Mint did not record: an empty column.
 */
function halftone(
  x: number,
  y: number,
  width: number,
  height: number,
  values: Array<number | null>,
  rows: number,
  p: Palette,
  topColor: (column: number) => string,
  floor = 0,
  line = false,
): string {
  const columns = values.length;
  if (!columns) return "";
  const known = values.filter((value): value is number => value !== null);
  const top = Math.max(...known, floor + 0.1);
  const gapX = width / columns;
  const gapY = height / rows;
  const dot = Math.min(gapX, gapY) * 0.58;
  const out: string[] = [];
  values.forEach((value, column) => {
    if (value === null) return;
    const lit = Math.min(rows, Math.max(1, Math.ceil(((value - floor) / Math.max(1e-9, top - floor)) * rows)));
    for (let row = 0; row < rows; row += 1) {
      const cx = x + column * gapX + gapX / 2;
      const cy = y + height - (row * gapY + gapY / 2);
      // The island's three inks: the top dot bright, the column dim, the rest barely there.
      // A line (Disk Growth's long history) lights only its top dot; every
      // other dot is Inkdot's unlit grid, so the line reads at a glance.
      const fill = row === lit - 1 ? topColor(column) : row < lit && !line ? p.column : p.unlit;
      const opacity = row === lit - 1 || line || row < lit ? "" : ' fill-opacity="0.4"';
      out.push(`<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(dot / 2)}" fill="${fill}"${opacity}/>`);
    }
  });
  return out.join("");
}

/** A value per column over `points`' span: the first recorded point at or after each moment (IslandHalftoneTrend.values). */
export function columnValues(
  points: Array<{ at: number; value: number | null }>,
  columns: number,
): Array<number | null> {
  if (points.length < 2) return points.length ? [points[0].value] : [];
  const first = points[0].at;
  const last = points[points.length - 1].at;
  if (!(last > first)) return [points[points.length - 1].value];
  return Array.from({ length: columns }, (_, column) => {
    const t = first + ((last - first) * column) / (columns - 1);
    const found = points.find((point) => point.at >= t - 1e-6);
    return found ? found.value : points[points.length - 1].value;
  });
}

// ---------------------------------------------------------------------------
// View Mac Status: the island's Get back card on top, then Disk and Memory,
// then the organized folders. One surface per group, hairlines between rows.
// ---------------------------------------------------------------------------

type IconName = "disk" | "memory" | "folder";

/** Small line glyphs, 16 × 16, in the spirit of the app's SF Symbols. */
function icon(name: IconName, x: number, y: number, color: string): string {
  const paths: Record<IconName, string> = {
    disk: `<rect x="1.5" y="4.5" width="13" height="8" rx="2"/><path d="M1.9 9.2h12.2"/>`,
    memory: `<rect x="2.5" y="4" width="11" height="8" rx="1.4"/><path d="M5.5 2v2M8 2v2M10.5 2v2M5.5 12v2M8 12v2M10.5 12v2"/>`,
    folder: `<path d="M2 4.6a1.1 1.1 0 0 1 1.1-1.1h2.8l1.4 1.6h5.6a1.1 1.1 0 0 1 1.1 1.1v6a1.1 1.1 0 0 1-1.1 1.1H3.1A1.1 1.1 0 0 1 2 12.2z"/>`,
  };
  return `<g transform="translate(${x} ${y})" fill="none" stroke="${color}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</g>`;
}

function surface(x: number, y: number, width: number, height: number, p: Palette): string {
  return `<rect x="${x + 0.3}" y="${y + 0.3}" width="${width - 0.6}" height="${height - 0.6}" rx="18" fill="${p.surface}" stroke="${p.hairline}" stroke-width="0.6"/>`;
}

function hairline(x1: number, y1: number, x2: number, y2: number, p: Palette): string {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${p.hairline}" stroke-width="0.6"/>`;
}

/** A legend row's dot; `free` is the empty part of a meter, drawn as an unlit dot. */
export type LegendRow = { title: string; color: string; bytes?: number; free?: boolean };

export type ResourceCard = {
  icon: "disk" | "memory";
  title: string;
  /** "391.1 GB / 494.4 GB" */
  usage: string;
  /** The card's number: a value, then what it is ("free", "idle"). */
  center: { value: string; label: string };
  legend: LegendRow[];
  totalBytes: number;
  usedBytes: number;
  care: string;
};

export type FolderCard = { name: string; status: string; care: string };

/** The island's Get back card (mint-nudge.ts builds it from Mint's files). */
export type GlanceNudge = {
  getBackBytes: number;
  optimizableBytes: number;
  safeToCleanBytes: number;
  series: Array<{ at: number; gb: number }>;
  rise?: string;
  level?: string;
};

export type GlanceInput = {
  appearance: Appearance;
  format: ByteFormatter;
  nudge?: GlanceNudge;
  disk?: ResourceCard;
  memory?: ResourceCard;
  folders?: FolderCard[];
  moreFolders?: number;
};

export const GLANCE_WIDTH = 680;
const CARD_GAP = 12;
const CARD_WIDTH = (GLANCE_WIDTH - CARD_GAP) / 2;
const NUDGE_HEIGHT = 124;
const RESOURCE_HEIGHT = 152;
const FOLDER_HEIGHT = 56;

/** "29.7 GB", "120 GB": the island always speaks GB (IslandFormat.gbUnit). */
function islandGB(bytes: number): string {
  const value = Math.max(0, bytes) / 1e9;
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} GB`;
}

/**
 * The island's Get back card, pulled: the number, "Can come back", the trend
 * once it rose with the dropdown's "+X in 30 days", the meter of what the
 * button removes in its buckets' colours, and the person's Notify me level.
 */
function nudgeCard(nudge: GlanceNudge, y: number, p: Palette): string {
  const w = GLANCE_WIDTH;
  const pad = 18;
  const parts: string[] = [surface(0, y, w, NUDGE_HEIGHT, p)];
  parts.push(orbSVG(pad + 7, y + 22, 14, 24, p.accent));
  parts.push(text(pad + 22, y + 26, "Get back", p.secondary, 13, { weight: 500 }));
  if (nudge.level) parts.push(caption(w - pad, y + 26, nudge.level, p.tertiary, "end"));
  parts.push(hero(pad, y + 64, islandGB(nudge.getBackBytes), p, 32));
  parts.push(text(pad, y + 84, "Can come back", p.secondary, 13));
  if (nudge.series.length >= 2) {
    const trendWidth = 176;
    const trendX = w - pad - trendWidth;
    const values = columnValues(
      nudge.series.map((point) => ({ at: point.at, value: point.gb })),
      34,
    );
    parts.push(halftone(trendX, y + 34, trendWidth, 40, values, 7, p, () => p.primary));
    if (nudge.rise) parts.push(caption(w - pad, y + 86, nudge.rise, p.tertiary, "end"));
  }
  const buckets = [
    { title: "Optimizable", bytes: nudge.optimizableBytes, color: GROUPS[0].color },
    { title: "Safe to clean", bytes: nudge.safeToCleanBytes, color: GROUPS[1].color },
  ].filter((bucket) => bucket.bytes > 0);
  const meter = dotMeter(pad, y + 100, w - 2 * pad, buckets, p);
  parts.push(meter.svg);
  let nextFree = pad;
  buckets.forEach((bucket, index) => {
    const at = Math.max(meter.starts[index], nextFree);
    parts.push(`<circle cx="${at + 1.5}" cy="${y + 113.5}" r="1.5" fill="${bucket.color}"/>`);
    parts.push(caption(at + 7, y + 117, bucket.title, p.tertiary));
    nextFree = at + 7 + monoWidth(bucket.title, 10.5) + 12;
  });
  return parts.join("");
}

/** A legend row's lit dot, the same in its legend and its bar: Keep is neutral ink, a group its tint at 0.85. */
function legendDot(row: LegendRow, p: Palette): { fill: string; opacity?: number } {
  return row.color === GROUPS[3].color ? { fill: p.keep } : { fill: row.color, opacity: LIT_OPACITY };
}

function resourceCard(card: ResourceCard | undefined, x: number, y: number, p: Palette, format: ByteFormatter): string {
  const w = CARD_WIDTH;
  const pad = 16;
  const frame = surface(x, y, w, RESOURCE_HEIGHT, p);
  if (!card) return `${frame}${orbSVG(x + w / 2, y + RESOURCE_HEIGHT / 2, 16, 36, p.faint)}`;
  // The bar is the legend: each row's dots in its tint, Keep in neutral ink,
  // free space unlit, so every legend dot points at its part of the bar.
  const rows = card.legend.filter((row) => !row.free);
  const split = cardMeterDots(card.legend, card.usedBytes, card.totalBytes, dotsThatFit(w - 2 * pad));
  const meterDots: Array<{ fill: string; opacity?: number } | null> = [];
  rows.forEach((row, index) => {
    for (let i = 0; i < split.counts[index]; i += 1) meterDots.push(legendDot(row, p));
  });
  for (let i = 0; i < split.free; i += 1) meterDots.push(null);
  const meter = { svg: dotRow(x + pad, y + 78, meterDots, p) };
  const legend = card.legend
    .map((row, index) => {
      const column = index % 2;
      const rx = x + pad + column * ((w - 2 * pad) / 2 + 6);
      const ry = y + 100 + Math.floor(index / 2) * 18;
      const room = (w - 2 * pad) / 2 - 6;
      const value = row.bytes === undefined ? "…" : format(row.bytes);
      const fill = row.free ? null : legendDot(row, p);
      const dot = `<circle cx="${rx + 1.5}" cy="${ry - 3.5}" r="1.7" fill="${fill ? fill.fill : p.unlit}"${fill?.opacity ? ` fill-opacity="${fill.opacity}"` : ""}/>`;
      return `${dot}${text(rx + 9, ry, fitText(row.title, room - 9 - textWidth(value, 12) - 8, 12), p.secondary, 12)}${text(rx + room, ry, value, p.secondary, 12, { anchor: "end" })}`;
    })
    .join("");
  const careOn = !["Off", "Locked", "…"].includes(card.care);
  return [
    frame,
    icon(card.icon, x + pad, y + 13, p.secondary),
    text(x + pad + 24, y + 25, card.title, p.primary, 13, { weight: 500 }),
    caption(x + w - pad, y + 25, card.usage, p.tertiary, "end"),
    hero(x + pad, y + 62, `${card.center.value} ${card.center.label}`, p, 26),
    meter.svg,
    legend,
    hairline(x + pad, y + 124, x + w - pad, y + 124, p),
    `<circle cx="${x + pad + 1.5}" cy="${y + 137.5}" r="1.5" fill="${careOn ? p.accent : p.faint}"/>`,
    caption(x + pad + 9, y + 141, fitMono(`Auto Care · ${card.care}`, w - 2 * pad - 9, 10.5), p.tertiary),
  ].join("");
}

function folderRow(folder: FolderCard, x: number, y: number, width: number, p: Palette): string {
  const pad = 16;
  const status = folder.status;
  const statusWidth = textWidth(status, 15, 300);
  return [
    icon("folder", x + pad, y + 13, p.secondary),
    text(x + pad + 24, y + 25, fitText(folder.name, width - 2 * pad - 24 - statusWidth - 12, 13, 500), p.primary, 13, {
      weight: 500,
    }),
    text(x + width - pad, y + 26, status, p.primary, 15, { weight: 300, anchor: "end" }),
    caption(x + pad + 24, y + 43, fitMono(`Auto Care · ${folder.care}`, width - 2 * pad - 24, 10.5), p.tertiary),
  ].join("");
}

/** Mint at a glance. Returns the SVG and its height. */
export function glanceSVG(input: GlanceInput): { svg: string; height: number } {
  const p = palette(input.appearance);
  const parts: string[] = [];
  let y = 0;
  if (input.nudge) {
    parts.push(nudgeCard(input.nudge, y, p));
    y += NUDGE_HEIGHT + CARD_GAP;
  }
  parts.push(resourceCard(input.disk, 0, y, p, input.format));
  parts.push(resourceCard(input.memory, CARD_WIDTH + CARD_GAP, y, p, input.format));
  y += RESOURCE_HEIGHT;
  const folders = (input.folders ?? []).slice(0, 2);
  if (folders.length) {
    y += CARD_GAP;
    // One surface for the folders, a hairline between them, never a card per row.
    parts.push(surface(0, y, GLANCE_WIDTH, FOLDER_HEIGHT, p));
    const cell = folders.length > 1 ? GLANCE_WIDTH / 2 : GLANCE_WIDTH;
    folders.forEach((folder, index) => parts.push(folderRow(folder, index * cell, y, cell, p)));
    if (folders.length > 1) parts.push(hairline(cell, y + 12, cell, y + FOLDER_HEIGHT - 12, p));
    y += FOLDER_HEIGHT;
    if (input.moreFolders) {
      y += 18;
      parts.push(caption(GLANCE_WIDTH - 2, y, `${input.moreFolders} more in Mint`, p.tertiary, "end"));
    }
  }
  const height = Math.ceil(y + 2);
  return { svg: `${svgOpen(GLANCE_WIDTH, height)}${parts.join("")}</svg>`, height };
}

// ---------------------------------------------------------------------------
// Detail-pane pictures: a number, then where it sits in the whole. They take
// the place of sentences (Yukun: a picture says it once).
// ---------------------------------------------------------------------------

export const PANE_WIDTH = 420;

/**
 * A scan's pane: a forecast from recent durations, never Mint's weighted rule
 * fraction, marked estimated. The working orb beside the title, the share as
 * a light number, Mint's own location and count on one quiet row, and an ink
 * meter (a Scan has decided nothing yet) lit from the left. Only Mint's
 * answer replaces it with the result.
 */
export function scanProgressSVG(input: {
  appearance: Appearance;
  title: string;
  estimate: number;
  phase?: string;
  files?: number;
  /** The working orb's angle; the caller advances it while Mint works. */
  turn?: number;
}): {
  svg: string;
  height: number;
} {
  const p = palette(input.appearance);
  const w = PANE_WIDTH;
  const phase = input.phase?.replace(/\s+/g, " ").trim() || "Preparing scan…";
  // Native discovery phases append counters after the ellipsis. The quiet
  // subtitle names the current location; full diagnostics stay out of it.
  const copyPhases: Record<string, string> = {
    walking: "Reading files…",
    metadata: "Checking file details…",
    fingerprinting: "Comparing file contents…",
    hashing: "Comparing file contents…",
    checkingUse: "Checking files in use…",
    // Optimizable's idle-file stages, in Mint's own words (CloneDedupeStore.scanLabel).
    selectingCompression: "Checking idle files…",
    measuringCompression: "Checking idle files…",
  };
  // Never Mint's own words: they follow the app's language and can name a person's folder ("正在搜索
  // Mint-device-coverage" beside English, Yukun 2026-11-13). Mint's stage codes get the extension's English; any
  // other phase is said by what is known: files read so far, or that Mint is scanning.
  const location =
    copyPhases[phase] ?? (input.files !== undefined || /\d/.test(phase) ? "Reading files…" : "Scanning…");
  // These counters are observations already supplied by Mint, not a new
  // traversal or a denominator. Keep them on the same small location row.
  const entryCount =
    phase.match(/…\s*([\d,]+)\s+entries checked/)?.[1] ??
    phase.match(/…\s*已(?:检查|檢查)\s*([\d,]+)\s*(?:项|項)/)?.[1];
  const observed = entryCount ? Number(entryCount.replace(/,/g, "")) : phase === "walking" ? input.files : undefined;
  const checked =
    observed !== undefined && Number.isSafeInteger(observed) && observed >= 0
      ? `${observed.toLocaleString("en-US")} checked`
      : undefined;
  const locationWidth = checked ? w - monoWidth(checked, 10.5) - 20 : w;
  const fraction = Number.isFinite(input.estimate) ? Math.min(0.99, Math.max(0, input.estimate)) : 0;
  const count = dotsThatFit(w);
  const lit = Math.floor(fraction * count);
  const dots = Array.from({ length: count }, (_, index) => (index < lit ? { fill: p.primary, opacity: 0.92 } : null));
  const height = 104;
  return {
    svg: `${svgOpen(w, height)}
${orbSVG(7, 13, 14, 24, p.primary, input.turn ?? 0.6)}
${text(22, 18, fitText(input.title, w - 22 - monoWidth("estimated", 10.5) - 12, 13, 500), p.secondary, 13, { weight: 500 })}
${caption(w, 18, "estimated", p.tertiary, "end")}
${hero(0, 56, `${Math.floor(fraction * 100)}%`, p, 30)}
${text(0, 78, fitText(location, locationWidth, 12.5), p.secondary, 12.5)}
${checked ? caption(w, 78, checked, p.tertiary, "end") : ""}
${dotRow(0, 96, dots, p)}
</svg>`,
    height,
  };
}

/**
 * Another group's look, on top of the pane the person is reading (2026-11-23: Yukun pressed ↵ on Optimizable, moved
 * to Safe to clean, and its 80-second scan was a small "Scanning…" in a row she was not on). One line: the working
 * orb, the group and its estimated share, Mint's count of files read, then the bar.
 */
export function lookStripSVG(input: {
  appearance: Appearance;
  title: string;
  estimate: number;
  files?: number;
  color: string;
  turn?: number;
}): { svg: string; height: number } {
  const p = palette(input.appearance);
  const w = PANE_WIDTH;
  const fraction = Number.isFinite(input.estimate) ? Math.min(0.99, Math.max(0, input.estimate)) : 0;
  const checked =
    input.files !== undefined && Number.isSafeInteger(input.files) && input.files >= 0
      ? `${input.files.toLocaleString("en-US")} checked`
      : "estimated";
  const line = `${input.title} · ${Math.floor(fraction * 100)}%`;
  const height = 40;
  return {
    svg: `${svgOpen(w, height)}
${orbSVG(7, 13, 14, 24, input.color, input.turn ?? 0.6)}
${text(22, 18, fitText(line, w - 22 - monoWidth(checked, 10.5) - 12, 13, 500), p.secondary, 13, { weight: 500 })}
${caption(w, 18, checked, p.tertiary, "end")}
${dotMeter(0, 34, w, [{ bytes: Math.max(fraction, 0.005), color: input.color }], p, 1).svg}
</svg>`,
    height,
  };
}

export type ListRow = {
  title: string;
  detail?: string;
  value: string;
  color?: string;
  /** Done: drawn faint with a line through it, as the app strikes a row before it folds away. */
  struck?: boolean;
};
/** A part of the whole a group belongs to; the group's own part is lit. */
export type WholePart = { bytes: number; lit: boolean };

/**
 * A group's contents: its total as a light number, one line of what it is,
 * where it sits in the whole (a dot meter, its share lit in its colour), then
 * its rows on one surface, largest first.
 */
export function listSVG(input: {
  appearance: Appearance;
  value: string;
  label: string;
  color: string;
  rows: ListRow[];
  more?: string;
  whole?: WholePart[];
  /**
   * A run's share done, 0…1: the bar fills with it in place of the group's share of the whole (2026-11-23: the
   * still bar under "Deleting · 0 of 104" read as a run that had stopped).
   */
  progress?: number;
}): { svg: string; height: number } {
  const p = palette(input.appearance);
  const w = PANE_WIDTH;
  const color = input.color;
  let meter = "";
  const progress =
    input.progress !== undefined && Number.isFinite(input.progress)
      ? Math.min(1, Math.max(0, input.progress))
      : undefined;
  if (progress !== undefined) {
    // At least one lit dot, so a run that has just started already shows where its bar is.
    meter = dotMeter(0, 74, w, [{ bytes: Math.max(progress, 0.005), color }], p, 1).svg;
  } else if (input.whole) {
    const lit = input.whole.filter((part) => part.lit).reduce((s, part) => s + Math.max(0, part.bytes), 0);
    const all = input.whole.reduce((s, part) => s + Math.max(0, part.bytes), 0);
    meter = dotMeter(0, 74, w, [{ bytes: lit, color }], p, all).svg;
  }
  const top = input.whole || progress !== undefined ? 108 : 90;
  const step = 26;
  const rows = input.rows
    .map((row, index) => {
      const y = top + index * step;
      const dot = row.color ? `<circle cx="1.7" cy="${y - 4}" r="1.7" fill="${row.color}"/>` : "";
      const x = row.color ? 12 : 0;
      // Columns by the room each label takes: the size at the right edge, the
      // detail ending 96 pt before it, the title in whatever is left of that.
      const valueStart = w - Math.max(textWidth(row.value, 13), 60) - 14;
      const detailText = row.detail ? fitMono(row.detail, 130, 10.5) : "";
      const detailEnd = Math.min(w - 96, valueStart);
      const titleEnd = row.detail ? detailEnd - monoWidth(detailText, 10.5) - 14 : valueStart;
      const detail = row.detail ? caption(detailEnd, y, detailText, p.tertiary, "end") : "";
      const title = text(x, y, fitText(row.title, titleEnd - x, 13), row.struck ? p.tertiary : p.primary, 13);
      const value = text(w, y, row.value, row.struck ? p.tertiary : p.secondary, 13, { anchor: "end" });
      const strike = row.struck ? hairlineStrike(x, y - 4.5, w, p) : "";
      return `<g opacity="${row.struck ? 0.75 : 1}">${dot}${title}${detail}${value}${strike}</g>${index < input.rows.length - 1 ? hairline(0, y + 9, w, y + 9, p) : ""}`;
    })
    .join("");
  const end = top + Math.max(0, input.rows.length - 1) * step + 10;
  const more = input.more ? caption(0, end + 20, input.more, p.tertiary) : "";
  const height = end + (input.more ? 28 : 6);
  const label = `<circle cx="1.7" cy="${54 - 4}" r="1.7" fill="${color}"${dotOpacity(color, p) ? ` fill-opacity="${LIT_OPACITY}"` : ""}/>${text(10, 54, fitText(input.label, w - 10, 13), p.secondary, 13)}`;
  const svg = `${svgOpen(w, height)}
${hero(0, 30, input.value, p, 30)}
${label}
${meter}
${rows}
${more}
</svg>`;
  return { svg, height };
}

function hairlineStrike(x1: number, y: number, x2: number, p: Palette): string {
  return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${p.secondary}" stroke-width="0.8"/>`;
}

/** `value` cut to fit `room` pt in the caption face. */
function fitMono(value: string, room: number, size: number): string {
  if (monoWidth(value, size) <= room) return value;
  const chars = [...value];
  const keep = Math.max(1, Math.floor(room / (0.61 * size)) - 1);
  return `${chars.slice(0, keep).join("").trimEnd()}…`;
}

export type TrendPoint = { at: number; bytes: number | null };

/**
 * One thing's size over time: its size now, how much it moved in the window,
 * then a line over every recorded moment with the window shaded, the way the
 * 2026-09-30 Store picture drew it. Yukun, 2026-11-12, on the dot column that
 * replaced it on 10-24: "非常牵强"; a line shows the trend at a glance. A moment
 * Mint did not record is a gap in the line, never zero.
 */
export function trendSVG(input: {
  appearance: Appearance;
  value: string;
  change: string;
  color: string;
  points: TrendPoint[];
  windowStart?: number;
  windowLabel?: string;
  format: ByteFormatter;
  startLabel: string;
  endLabel: string;
}): { svg: string; height: number } {
  const p = palette(input.appearance);
  const w = PANE_WIDTH;
  const top = 84;
  const chartHeight = 150;
  const bottom = top + chartHeight;
  const known = input.points.filter((point) => point.bytes !== null) as Array<{ at: number; bytes: number }>;
  const first = input.points[0]?.at ?? 0;
  const last = input.points[input.points.length - 1]?.at ?? first + 1;
  const span = Math.max(1, last - first);
  const max = Math.max(1, ...known.map((point) => point.bytes));
  const min = Math.min(max, ...known.map((point) => point.bytes));
  // Start the axis a little under the smallest value so a change reads as a change.
  const floor = Math.max(0, min - (max - min) * 0.35);
  // 5 pt in from each side, so the line's ends and the last moment's dot are never cut.
  const x = (at: number) => ((at - first) / span) * (w - 10) + 5;
  const y = (bytes: number) => bottom - ((bytes - floor) / Math.max(1, max - floor)) * (chartHeight - 14);
  const at = (point: { at: number; bytes: number }) => `${x(point.at).toFixed(1)} ${y(point.bytes).toFixed(1)}`;

  // Each unbroken run of recorded moments is one line; a missing moment ends it.
  const runs: Array<Array<{ at: number; bytes: number }>> = [];
  let run: Array<{ at: number; bytes: number }> = [];
  for (const point of input.points) {
    if (point.bytes === null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push({ at: point.at, bytes: point.bytes });
  }
  if (run.length) runs.push(run);

  const lines = runs
    .map((segment) => {
      if (segment.length === 1) {
        return `<circle cx="${x(segment[0].at).toFixed(1)}" cy="${y(segment[0].bytes).toFixed(1)}" r="2.2" fill="${input.color}"/>`;
      }
      const d = segment.map((point, index) => `${index ? "L" : "M"}${at(point)}`).join(" ");
      const left = x(segment[0].at).toFixed(1);
      const right = x(segment[segment.length - 1].at).toFixed(1);
      return `<path d="${d} L${right} ${bottom} L${left} ${bottom} Z" fill="${p.primary}" fill-opacity="0.06"/><path d="${d}" fill="none" stroke="${input.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    })
    .join("");
  const end = known[known.length - 1];
  const endDot = end
    ? `<circle cx="${x(end.at).toFixed(1)}" cy="${y(end.bytes).toFixed(1)}" r="4" fill="${input.color}"/>`
    : "";
  const shadeLeft = input.windowStart !== undefined ? x(input.windowStart) : undefined;
  const shade =
    shadeLeft !== undefined && input.windowStart! > first
      ? `<rect x="${shadeLeft.toFixed(1)}" y="${top - 6}" width="${(w - shadeLeft).toFixed(1)}" height="${chartHeight + 6}" rx="4" fill="${p.surface}"/>${
          input.windowLabel
            ? caption(
                Math.min(shadeLeft + 6, w - monoWidth(input.windowLabel, 10.5)),
                top + 8,
                input.windowLabel,
                p.tertiary,
              )
            : ""
        }`
      : "";
  const height = bottom + 24;
  const svg = `${svgOpen(w, height)}
${hero(0, 30, input.value, p, 30)}
<circle cx="1.7" cy="50" r="1.7" fill="${input.color}"/>${text(10, 54, input.change, p.secondary, 13)}
${shade}
<line x1="0" y1="${bottom}" x2="${w}" y2="${bottom}" stroke="${p.hairline}"/>
${caption(w, top - 12, input.format(max), p.tertiary, "end")}
${lines}
${endDot}
${caption(0, bottom + 18, input.startLabel, p.tertiary)}
${caption(w, bottom + 18, input.endLabel, p.tertiary, "end")}
</svg>`;
  return { svg, height };
}

// ---------------------------------------------------------------------------
// AI Agents (2026-12-23, Yukun: "就按这版做"): one tool's space as a field of dots, each colour one way it comes back.
// A colour's width is its share, the rows under the field say what it is, and what came back is where dots are gone.
// ---------------------------------------------------------------------------

export const FIELD_COLUMNS = 42;
export const FIELD_ROWS = 7;
const FIELD_TOP = 56;
/** The baseline of the first row under the field, and from one row to the next. */
const FIELD_LIST = 166;
const FIELD_STEP = 49;
/** Four ways and a line under them, still above Raycast's bar (it floats over the pane's last 12 pt). */
const FIELD_STEP_TIGHT = 44;
const FIELD_FLOOR = 342;
/** The groups' colours on paper: the app's own are too pale for a dot on Raycast's light window. */
const PAPER_INK: Record<GroupKey, string | undefined> = {
  optimizable: "#12A150",
  safeToClean: "#2F7BEA",
  yours: "#D08A00",
  keep: undefined,
};
export const wayInk = (way: GroupKey, appearance: Appearance): string =>
  way === "keep"
    ? palette(appearance).keep
    : ((appearance === "light" ? PAPER_INK[way] : undefined) ?? GROUPS.find((group) => group.key === way)!.color);

/** Whole columns only, so the colours meet in straight edges; anything there is keeps one. */
export type FieldBlock = {
  way: GroupKey;
  columns: number;
  /** Keep in more than one tone: what a tool is made of when nothing of it can come back. */
  shade?: number;
  /** Dots from its end that are in the Trash: drained, and still there. */
  dimmed?: number;
  /** One file of it: these dots stay lit (first, then the one past the last). */
  lit?: [number, number];
};
export type FieldRow = {
  way: GroupKey;
  title: string;
  line?: string;
  value: string;
  shade?: number;
  /** Nothing of it is on the disk any more: its dot is out. */
  out?: boolean;
};
export type FieldInput = {
  appearance: Appearance;
  figure: string;
  label: string;
  /** On the figure's line, right: what the figure is of. */
  aside?: string;
  blocks: FieldBlock[];
  /** A run: dots of one block that went, from its end; `lead` lights the column that goes next. */
  gone?: { block: number; dots: number; lead: boolean };
  /** One file: every other dot is drained. */
  one?: boolean;
  rows?: FieldRow[];
  facts?: Array<{ text: string; title: string; path?: boolean }>;
  note?: string;
};

/** What Raycast shows above its bottom bar (measured on 2.18.1): a taller pane hides its last lines under it. */
export const PANE_ROOM = 362;
/** A list row beside a pane: Raycast's own margins, icon and gaps leave this much for the name and its figures. */
const ROW_ROOM = 194;
/** Whether a row can hold its name, its size and `extra` pt beside them; Raycast cuts what does not fit. */
export const rowFits = (title: string, figure: string, extra = 0): boolean =>
  textWidth(title, 13) + textWidth(figure, 13) + extra <= ROW_ROOM;

function fieldDots(input: FieldInput, p: Palette): string {
  const step = PANE_WIDTH / FIELD_COLUMNS;
  const out: string[] = [];
  let column = 0;
  const dot = (row: number, radius: number, fill: string, opacity = 1) => {
    const alpha = opacity < 1 ? ` fill-opacity="${Math.round(opacity * 100) / 100}"` : "";
    out.push(
      `<circle cx="${round((column + 0.5) * step)}" cy="${round(FIELD_TOP + (row + 0.5) * step)}" r="${radius}" fill="${fill}"${alpha}/>`,
    );
  };
  input.blocks.forEach((block, index) => {
    const ink = wayInk(block.way, input.appearance);
    const gone = input.gone?.block === index ? input.gone : undefined;
    const left = block.columns * FIELD_ROWS - (gone?.dots ?? 0);
    const columns = Math.ceil(left / FIELD_ROWS);
    for (let at = 0; at < columns && column < FIELD_COLUMNS; at += 1, column += 1) {
      const leads = gone?.lead === true && at === columns - 1;
      for (let row = 0; row < FIELD_ROWS; row += 1) {
        const id = at * FIELD_ROWS + row;
        if (id >= left) dot(row, 1.6, p.unlit);
        else if (leads) dot(row, 3.6, p.primary);
        else {
          const drained = id >= left - (block.dimmed ?? 0);
          const off = input.one && !(block.lit && id >= block.lit[0] && id < block.lit[1]);
          dot(row, 3, ink, off ? (block.way === "keep" ? 0.3 : 0.2) : drained ? 0.3 : (block.shade ?? 1));
        }
      }
    }
  });
  // What came back: where the dots were.
  for (; column < FIELD_COLUMNS; column += 1) for (let row = 0; row < FIELD_ROWS; row += 1) dot(row, 1.6, p.unlit);
  return out.join("");
}

/** Whether a row's second line is drawn whole beside the row's figure. */
export const lineFits = (line: string): boolean => textWidth(line, 11.5) <= PANE_WIDTH - 20 - 76;

export function agentFieldSVG(input: FieldInput): { svg: string; height: number } {
  const p = palette(input.appearance);
  const w = PANE_WIDTH;
  const out: string[] = [];
  const match = input.figure.match(/^([\d.,]+)\s*(.*)$/u);
  const number = match?.[1] ?? input.figure;
  const words = [match?.[2], input.label].filter(Boolean).join(" ");
  const wordsX = textWidth(number, 38, 300) * 0.93 + 6;
  out.push(text(0, 34, number, p.primary, 38, { weight: 300 }));
  out.push(text(wordsX, 34, words, p.tertiary, 17, { weight: 300 }));
  if (input.aside && wordsX + textWidth(words, 17, 300) + 14 + textWidth(input.aside, 13) <= w)
    out.push(text(w, 34, input.aside, p.tertiary, 13, { anchor: "end" }));
  out.push(fieldDots(input, p));
  let y = FIELD_LIST;
  const rows = input.rows ?? [];
  const lined = input.note && rows.length > 3 ? FIELD_STEP_TIGHT : FIELD_STEP;
  const step = rows.some((row) => row.line) ? lined : 34;
  rows.forEach((row, index) => {
    const at = FIELD_LIST + index * step;
    const quiet = row.way === "keep" && rows.some((other) => other.way !== "keep");
    const ink = quiet || row.out ? p.secondary : p.primary;
    const fill = row.out ? p.faint : wayInk(row.way, input.appearance);
    const shade = row.shade === undefined || row.out ? "" : ` fill-opacity="${row.shade}"`;
    out.push(`<circle cx="4" cy="${round(at - 4.6)}" r="3.4" fill="${fill}"${shade}/>`);
    out.push(text(20, at, row.title, ink, 13.5, { weight: 500 }));
    out.push(text(w, at + 1, row.value, ink, 17, { anchor: "end", weight: 300 }));
    if (row.line) out.push(text(20, at + 17, fitText(row.line, w - 20 - 76, 11.5), p.tertiary, 11.5));
    y = at + (row.line ? 17 : 0);
  });
  for (const fact of input.facts ?? []) {
    const lines = fact.path ? wrapPath(fact.text, w, 11.5) : wrapWords(fact.text, w, 13, 3);
    lines.forEach((line, index) => {
      const at = y + index * 18;
      out.push(fact.path ? text(0, at, line, p.primary, 11.5, { mono: true }) : text(0, at, line, p.primary, 13));
    });
    y += (lines.length - 1) * 18 + 17;
    out.push(text(0, y, fact.title, p.tertiary, 11.5));
    y += 27;
  }
  if (input.facts?.length) y -= 27;
  if (input.note) {
    y = Math.min(FIELD_FLOOR, y + 30);
    out.push(text(0, y, fitText(input.note, w, 11.5), p.tertiary, 11.5));
  }
  const height = round(y + 8);
  return { svg: `${svgOpen(w, height)}\n${out.join("\n")}\n</svg>`, height };
}

/** Words over at most `most` lines, the last one cut. */
function wrapWords(value: string, room: number, size: number, most: number): string[] {
  const lines: string[] = [];
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (textWidth(`${last} ${word}`, size) <= room || lines.length === most))
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.map((line) => fitText(line, room, size));
}

/** A path over at most two lines, broken after a folder; a longer one loses its middle. */
function wrapPath(path: string, room: number, size: number): string[] {
  const most = Math.max(8, Math.floor(room / monoWidth("m", size)));
  const kept = path.length > most * 2 ? `${path.slice(0, most - 1)}…${path.slice(path.length - most + 8)}` : path;
  if (kept.length <= most) return [kept];
  const folder = kept.lastIndexOf("/", most - 1) + 1;
  const at = folder > most / 3 && kept.length - folder <= most ? folder : most;
  return [kept.slice(0, at), kept.slice(at)];
}

/** A list row's small dots: which ways the tool's space can come back, without opening it. */
export function wayDotsIcon(ways: GroupKey[], appearance: Appearance): string {
  const dots = ways
    .map((way, index) => {
      const cx = 13.4 - (ways.length - 1 - index) * 5.2;
      return `<circle cx="${round(cx)}" cy="8" r="1.9" fill="${wayInk(way, appearance)}"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${dots}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

// ---------------------------------------------------------------------------
// The plan wall (2026-11-10): a small copy of Mint's plan page. Left, on a
// surface, what Mint has done here and its 3-year value with the page's own
// chart (Mint sends both lines' points, PlanPageRoomChart.Geometry.lines);
// right, the page's title, what is ready now, and the plans on sale, each with
// the key that buys it.
// ---------------------------------------------------------------------------

export type PlanWallValue = {
  title: string;
  estimate: string;
  worthText: string;
  line: string;
  /** The page's drawing: points in a `width` × `height` frame, Today at x 0. */
  chart: { width: number; height: number; axis?: number; mint: number[][]; never: number[][] };
  gapLabel: string;
  withMint: string;
  neverClean: string;
  today: string;
  threeYears: string;
  sentence: string;
  footer: Array<{ figure: string; label: string }>;
};

export type PlanWallInput = {
  appearance: Appearance;
  format: ByteFormatter;
  title: string;
  status?: string;
  value?: PlanWallValue;
  /** `figure` is the page's own "6 GB" when Mint sent it; else the bytes are written by `format`. */
  ready: {
    bytes: number;
    figure?: string;
    label: string;
    parts: Array<{ title: string; bytes: number; color: string }>;
  };
  plans: Array<{ price: string; suffix?: string; line: string; terms: string; key: string }>;
  /** The page's "what a plan changes" rows, shown in ready now's place when nothing is ready. */
  unlocks?: Array<{ name: string; free: string; plan: string; planSize: number }>;
};

const PLAN_LEFT = 324;
const PLAN_GUTTER = 44;
const PLAN_RIGHT = 312;
const PLAN_HEIGHT = 316;

/** `terms` broken at its " · " into lines that fit `room` at `size`. */
export function wrapTerms(terms: string, room: number, size: number): string[] {
  const lines: string[] = [];
  for (const piece of terms.split(" · ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && textWidth(`${last} · ${piece}`, size) <= room)
      lines[lines.length - 1] = `${last} · ${piece}`;
    else lines.push(piece);
  }
  return lines;
}

/** The y of a polyline at x, between its points. */
function lineYAt(points: number[][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let index = 1; index < points.length; index += 1) {
    const [x1, y1] = points[index];
    const [x0, y0] = points[index - 1];
    if (x <= x1) return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

/**
 * Where the gap's figure fits between the two lines, from the gap's middle
 * rightwards, short of the lines' ends (the page's own rule); undefined when
 * it fits nowhere, and it is then left out, as the page does.
 */
export function gapLabelBox(
  mint: number[][],
  never: number[][],
  width: number,
  label: { width: number; height: number },
): { x: number; y: number } | undefined {
  const pad = 3;
  for (let center = 0.58; center * width + label.width / 2 <= width - 10; center += 0.02) {
    const left = center * width - label.width / 2;
    let above = -Infinity;
    let below = Infinity;
    for (let x = left; x <= left + label.width; x += 2) {
      above = Math.max(above, lineYAt(mint, x));
      below = Math.min(below, lineYAt(never, x));
    }
    if (below - above >= label.height + 2 * pad) return { x: center * width, y: (above + below) / 2 };
  }
  return undefined;
}

/** A figure with what surrounds it small: a currency sign raised before it ("$114"), a unit after it ("6 GB"). */
function figure(x: number, y: number, value: string, size: number, ink: string, signInk: string): string {
  const match = value.match(/^(\D*)([\d.,\s]*\d)(\D*)$/u);
  if (!match) return text(x, y, value, ink, size, { weight: 300 });
  const [, sign, amount, after] = match;
  const small = round(size * 0.46);
  const lift = round(size * 0.33);
  const lead = sign
    ? `<tspan font-size="${small}" fill="${signInk}" dy="${-lift}">${escapeXML(sign)}</tspan><tspan dx="1.5" dy="${lift}">${escapeXML(amount)}</tspan>`
    : escapeXML(amount);
  const unit = Math.max(12, round(size * 0.3));
  const tail = after.trim()
    ? `<tspan font-size="${unit}" font-weight="400" letter-spacing="0" fill="${signInk}" dx="${round(size * 0.06 + 2)}">${escapeXML(after.trim())}</tspan>`
    : "";
  return `<text x="${round(x)}" y="${round(y)}" fill="${ink}" font-size="${size}" font-weight="250" letter-spacing="${round(size * -0.02)}" style="font-variant-numeric: tabular-nums">${lead}${tail}</text>`;
}

/** Equal dots as one stroke, so many of them stay a few kilobytes. */
function dots(points: Array<[number, number]>, diameter: number, ink: string): string {
  const d = points.map(([x, y]) => `M${round(x)} ${round(y)}h.01`).join("");
  return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${diameter}" stroke-linecap="round"/>`;
}

/** The fan's grain where it is widest: dots 5.4 pt apart, 2.7 pt across. */
const FAN_STEP = 5.4;
const FAN_DOT = 2.8;

/**
 * The room Mint gives back, as a fan of dots: a column per moment, from the room with Mint (its top dot, in ink)
 * down to the room when nothing is cleaned. The two lines are the plan page's (PlanPageRoomChart), at the page's
 * own proportions; the dots grow as the gap does, so the picture opens from today to year 3.
 */
function roomFan(value: PlanWallValue, x: number, y: number, width: number, height: number, p: Palette): string {
  const { mint, never, ...chart } = value.chart;
  const ceiling = Math.min(...mint.map((point) => point[1]), ...never.map((point) => point[1]));
  const sx = width / chart.width;
  const sy = height / ((chart.axis ?? chart.height - 16) - ceiling);
  const columns = Math.floor((width - FAN_DOT) / FAN_STEP) + 1;
  const step = (width - FAN_DOT) / (columns - 1);
  const edges = Array.from({ length: columns }, (_, column) => {
    const at = column * step + FAN_DOT / 2;
    const top = (lineYAt(mint, at / sx) - ceiling) * sy;
    return { x: x + at, top: y + top, bottom: y + Math.max(top, (lineYAt(never, at / sx) - ceiling) * sy) };
  });
  // One pitch everywhere, so the rows run on as lines beside the ink one; the gap's edge falls between two rows, and
  // the last dot is as large as what is left of its row. Dots of one size are one path.
  const bySize = new Map<number, Array<[number, number]>>();
  for (const edge of edges) {
    const gap = edge.bottom - edge.top;
    for (let row = 1; (row - 1) * FAN_STEP < gap; row++) {
      const size = Math.round(FAN_DOT * Math.min(1, gap / FAN_STEP - (row - 1)) * 5) / 5;
      if (size < 0.8) continue;
      bySize.set(size, [...(bySize.get(size) ?? []), [edge.x, edge.top + row * FAN_STEP]]);
    }
  }
  const back = [...bySize].map(([size, points]) => dots(points, size, p.accent));
  const end = edges[edges.length - 1];
  const under = edges[Math.round(columns * 0.6)];
  const axisY = Math.max(end.bottom, under.bottom + 8) + 19;
  return [
    ...back,
    dots(
      edges.map((edge): [number, number] => [edge.x, edge.top]),
      FAN_DOT,
      p.primary,
    ),
    text(x + width, end.top - 9, value.withMint, p.primary, 10.5, { weight: 500, anchor: "end" }),
    text(under.x, under.bottom + 18, value.neverClean, p.tertiary, 10.5, { weight: 500, anchor: "end" }),
    caption(x, axisY, value.today, p.tertiary),
    caption(x + width, axisY, value.threeYears, p.tertiary, "end"),
  ].join("");
}

/** What Mint has done here and what that is worth: the figure, the fan, and the plan page's sentence. */
function valueColumn(value: PlanWallValue, p: Palette): string {
  const w = PLAN_LEFT;
  const back = value.gapLabel.match(/^([\d.,]+\s*\S+)\s+(.+)$/u);
  const figures = [
    ...(back
      ? [{ figure: back[1], label: back[2], accent: true }]
      : [{ figure: value.gapLabel, label: "", accent: true }]),
    ...value.footer.map((count) => ({ ...count, accent: false })),
  ];
  const each = w / 3;
  return [
    text(0, 13, fitText(value.title, w - monoWidth(value.estimate, 10.5) - 12, 12.5, 500), p.secondary, 12.5, {
      weight: 500,
    }),
    caption(w, 13, value.estimate, p.tertiary, "end"),
    figure(0, 70, value.worthText, 58, p.primary, p.tertiary),
    text(0, 93, fitText(value.line, w, 12), p.secondary, 12),
    roomFan(value, 0, 124, w, 118, p),
    ...figures
      .slice(0, 3)
      .map((item, index) =>
        [
          figure(index * each, 263, item.figure, 20, p.primary, p.tertiary),
          item.accent ? `<circle cx="${index * each + 1.6}" cy="276.6" r="1.6" fill="${p.accent}"/>` : "",
          caption(index * each + (item.accent ? 8 : 0), 280, item.label, p.tertiary),
        ].join(""),
      ),
    text(0, 313, fitText(value.sentence, w, 11.5), p.secondary, 11.5),
  ].join("");
}

/** One of the page's comparison rows: the name, the free side struck through, then the plan's side. */
function unlockRow(
  row: NonNullable<PlanWallInput["unlocks"]>[number],
  x: number,
  y: number,
  width: number,
  p: Palette,
) {
  const planWidth = Math.max(58, textWidth(row.plan, row.planSize, 400));
  const planX = x + width - planWidth;
  const arrowX = planX - 16;
  const freeEnd = arrowX - 12;
  const freeWidth = monoWidth(row.free, 10.5);
  return [
    text(x, y, fitText(row.name, freeEnd - freeWidth - 12 - x, 13.5, 500), p.primary, 13.5, { weight: 500 }),
    caption(freeEnd, y, row.free, p.tertiary, "end"),
    `<line x1="${round(freeEnd - freeWidth)}" y1="${round(y - 3.6)}" x2="${round(freeEnd)}" y2="${round(y - 3.6)}" stroke="${p.tertiary}" stroke-width="0.8"/>`,
    text(arrowX, y, "→", p.faint, 11, { anchor: "middle" }),
    text(planX, y + (row.planSize > 14 ? 1.5 : 0), row.plan, p.primary, row.planSize, { weight: 400 }),
  ].join("");
}

/** Two line icons in a 14 pt box, 1.2 pt strokes: what the price keeps giving, and the way back. */
const PLAN_ICONS = {
  update: "M11.7 5.4A5.1 5.1 0 1 0 12.1 7.6M11.9 2.5V5.5H8.9",
  refund: "M5.2 2.9 2.5 5.6 5.2 8.3M2.7 5.6H8.6A3.1 3.1 0 0 1 8.6 11.8H5.4",
} as const;

function planIcon(name: keyof typeof PLAN_ICONS, x: number, y: number, ink: string): string {
  return `<path transform="translate(${round(x)} ${round(y)})" d="${PLAN_ICONS[name]}" fill="none" stroke="${ink}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** The key that buys, in its cap. */
function keyCap(right: number, y: number, key: string, ink: string, line: string): string {
  const width = Math.max(22, monoWidth(key, 11) + 12);
  return `<rect x="${round(right - width)}" y="${y}" width="${round(width)}" height="20" rx="6" fill="none" stroke="${line}" stroke-width="0.8"/>${text(right - width / 2, y + 14, key, ink, 11, { mono: true, anchor: "middle" })}`;
}

type WallPlan = PlanWallInput["plans"][number];

/** One plan alone: the page's one inverted surface, the price on it, and its terms each with its icon. */
function soloPlan(plan: WallPlan, x: number, y: number, width: number, height: number, p: Palette): string {
  const pad = 18;
  const [updates, refund, ...rest] = plan.terms.split(" · ");
  const size = 11;
  const termY = y + height - 17;
  const tail = rest.join(" · ");
  const words = 36 + textWidth(updates, size) + textWidth(refund ?? "", size) + monoWidth(tail, 10.5);
  const secondX = x + pad + 18 + textWidth(updates, size) + Math.max(8, (width - 2 * pad - words) / 2);
  const iconInk = p.onInverse(0.62);
  return [
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="18" fill="${p.inverse}"/>`,
    figure(x + pad, y + 52, plan.price, 42, p.onInverse(0.9), p.onInverse(0.5)),
    text(x + pad, y + 73, plan.line, p.onInverse(0.62), 12.5, { weight: 500 }),
    keyCap(x + width - pad, y + 18, plan.key, p.onInverse(0.62), p.onInverse(0.24)),
    hairlineIn(x + pad, y + 87, x + width - pad, p.onInverse(0.1)),
    planIcon("update", x + pad - 1, termY - 11, iconInk),
    text(x + pad + 18, termY, updates, p.onInverse(0.72), size),
    refund ? planIcon("refund", secondX, termY - 11, iconInk) : "",
    refund ? text(secondX + 18, termY, refund, p.onInverse(0.72), size) : "",
    tail ? caption(x + width - pad, termY, tail, p.onInverse(0.5), "end") : "",
  ].join("");
}

function hairlineIn(x1: number, y: number, x2: number, ink: string): string {
  return `<line x1="${round(x1)}" y1="${round(y)}" x2="${round(x2)}" y2="${round(y)}" stroke="${ink}" stroke-width="0.8"/>`;
}

/** One of two plans: the first inverted, the second on the page's surface. */
function halfPlan(plan: WallPlan, x: number, y: number, width: number, height: number, first: boolean, p: Palette) {
  const pad = 14;
  const ink = first ? p.onInverse : undefined;
  return [
    first
      ? `<rect x="${round(x)}" y="${y}" width="${round(width)}" height="${height}" rx="18" fill="${p.inverse}"/>`
      : surface(x, y, width, height, p),
    figure(x + pad, y + 42, plan.price, 28, ink?.(0.9) ?? p.primary, ink?.(0.5) ?? p.tertiary),
    keyCap(x + width - 12, y + 12, plan.key, ink?.(0.62) ?? p.secondary, ink?.(0.24) ?? p.faint),
    text(x + pad, y + 62, fitText(plan.line, width - 2 * pad, 12, 500), ink?.(0.62) ?? p.secondary, 12, {
      weight: 500,
    }),
    ...wrapTerms(plan.terms, width - 2 * pad, 10.5)
      .slice(0, 3)
      .map((line, row) =>
        text(x + pad, y + 84 + row * 14, fitText(line, width - 2 * pad, 10.5), ink?.(0.62) ?? p.tertiary, 10.5),
      ),
  ].join("");
}

function offerColumn(input: PlanWallInput, x: number, width: number, p: Palette): string {
  const parts: string[] = [];
  parts.push(text(x, 21, fitText(input.title, width, 24), p.primary, 24, { weight: 400 }));
  if (input.status) {
    parts.push(`<circle cx="${x + 2}" cy="${40.5}" r="1.7" fill="${p.warn}"/>`);
    parts.push(text(x + 10, 44.5, fitText(input.status, width - 10, 12), p.secondary, 12));
  }
  // What is ready now: the figure, its two buckets, and Mint's planet;
  // nothing when Mint knows of nothing (the page hides "ready now" at 0).
  const ready = input.ready.bytes > 0 || Boolean(input.ready.figure);
  if (ready) {
    parts.push(figure(x - 1, 109, input.ready.figure ?? input.format(input.ready.bytes), 48, p.primary, p.tertiary));
    parts.push(text(x, 128, input.ready.label, p.secondary, 12.5, { weight: 500 }));
    parts.push(orbSVG(x + width - 50, 114, 100, 340, p.accent, 0.6, 2.7));
    input.ready.parts.forEach((part, index) => {
      const y = 152 + index * 17;
      const value = input.format(part.bytes);
      const room = width - 118;
      parts.push(`<circle cx="${x + 1.7}" cy="${y - 4}" r="1.7" fill="${part.color}"/>`);
      parts.push(text(x + 10, y, fitText(part.title, room - 18 - textWidth(value, 11.5), 11.5), p.secondary, 11.5));
      parts.push(text(x + room, y, value, p.primary, 11.5, { anchor: "end" }));
    });
  }
  // Nothing ready (the page hides "ready now" at 0): the page's own rows of what a plan changes,
  // so the column never has a hole above the plans.
  if (!ready && input.unlocks?.length) {
    input.unlocks.slice(0, 2).forEach((row, index) => {
      const y = 100 + index * 42;
      parts.push(unlockRow(row, x, y, width, p));
      if (index === 0) parts.push(hairline(x, y + 20, x + width, y + 20, p));
    });
  }
  // The plans, last and brightest: the price, its line, its terms, and the key that buys it.
  const top = 194;
  const height = PLAN_HEIGHT - top;
  if (input.plans.length === 1) parts.push(soloPlan(input.plans[0], x, top, width, height, p));
  else {
    const gap = 10;
    const each = (width - gap * (input.plans.length - 1)) / input.plans.length;
    input.plans.forEach((plan, index) =>
      parts.push(halfPlan(plan, x + index * (each + gap), top, each, height, index === 0, p)),
    );
  }
  return parts.join("");
}

/** The plan wall. Returns the SVG and its size; without Mint's value (Mint 1.2.0) only the right column. */
export function planWallSVG(input: PlanWallInput): { svg: string; width: number; height: number } {
  const p = palette(input.appearance);
  if (!input.value) {
    const width = PLAN_RIGHT + 40;
    return {
      svg: `${svgOpen(width, PLAN_HEIGHT)}${offerColumn(input, 0, width, p)}</svg>`,
      width,
      height: PLAN_HEIGHT,
    };
  }
  const width = PLAN_LEFT + PLAN_GUTTER + PLAN_RIGHT;
  const svg = `${svgOpen(width, PLAN_HEIGHT)}${valueColumn(input.value, p)}${offerColumn(input, PLAN_LEFT + PLAN_GUTTER, PLAN_RIGHT, p)}</svg>`;
  return { svg, width, height: PLAN_HEIGHT };
}
