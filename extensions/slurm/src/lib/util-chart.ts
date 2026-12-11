// Inline SVG charts for the job detail's main panel: live utilization (below)
// and the pending job's queue / dependency view (listChart, further down).
//
// Raycast markdown renders `data:image/svg+xml;base64,…` images, which gives us
// real bars, colour and alignment — none of which a markdown table can do
// (Unicode block gauges in a table cell never line up and look like text art).
//
// Layout, one row per GPU, two columns:
//
//   GPU 0   ████████████░░░░  87%     ██████░░░░░░░░  110 / 141 GB
//           └─ compute ─────┘          └─ memory ─────────────────┘
//
// plus an optional "CPU / RAM" row for the job's cgroup in the same columns
// (CPU under compute, RAM under memory), in the panel's light/dark appearance.
//
// Colours carry meaning per column, not a generic "high = bad" scale: a GPU at
// 100% compute is the goal, so compute is green and turns orange only when the
// device sits mostly idle (< 30%, the usual "wasting an allocation" signal);
// memory is a neutral blue that turns red only near out-of-memory (≥ 95%).

export type ChartRow = {
  label: string;
  compute: number | null; // percent
  memory: number | null; // percent
  memoryText?: string; // e.g. "110 / 141 GB"; defaults to the percentage
};

export type Theme = { text: string; muted: string; track: string; rule: string };

export const THEMES: Record<"light" | "dark", Theme> = {
  dark: { text: "#F2F2F7", muted: "#98989F", track: "#3A3A3E", rule: "#48484A" },
  light: { text: "#1C1C1E", muted: "#6E6E73", track: "#E5E5EA", rule: "#D1D1D6" },
};

type Kind = "compute" | "memory";

function fill(kind: Kind, pct: number): string {
  if (kind === "compute") return pct < 30 ? "#FF9F0A" : "#30D158";
  return pct >= 95 ? "#FF453A" : "#0A84FF";
}

const W = 460;
const LABEL_W = 64;
const COL_GAP = 20;
const VALUE_W = 34; // room for "100%" right of a compute bar
const MEM_VALUE_W = 86; // room for "110 / 141 GB"
const COL_W = (W - LABEL_W - COL_GAP) / 2;
const BAR_H = 10;
const ROW_H = 26;
const HEAD_H = 22;
export const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif`;

export function utilizationChart(
  rows: ChartRow[],
  opts: { appearance: "light" | "dark"; host?: ChartRow | null; title?: string },
): string {
  const t = THEMES[opts.appearance];
  const all = opts.host ? [...rows, opts.host] : rows;
  const hostGap = opts.host && rows.length ? 10 : 0;
  const height = HEAD_H + all.length * ROW_H + hostGap + 4;
  const x1 = LABEL_W;
  const x2 = LABEL_W + COL_W + COL_GAP;

  const out: string[] = [];
  out.push(
    `<text x="${x1}" y="14" font-size="11" fill="${t.muted}" font-weight="500" letter-spacing="0.3">COMPUTE</text>`,
    `<text x="${x2}" y="14" font-size="11" fill="${t.muted}" font-weight="500" letter-spacing="0.3">MEMORY</text>`,
  );

  all.forEach((r, i) => {
    const isHost = opts.host != null && i === all.length - 1;
    const y = HEAD_H + i * ROW_H + (isHost ? hostGap : 0);
    if (isHost && hostGap) {
      out.push(`<line x1="0" x2="${W}" y1="${y - hostGap / 2 + 1}" y2="${y - hostGap / 2 + 1}" stroke="${t.rule}" />`);
    }
    const cy = y + ROW_H / 2;
    out.push(
      `<text x="0" y="${cy + 4}" font-size="12" fill="${isHost ? t.muted : t.text}" font-weight="${isHost ? 400 : 600}">${esc(r.label)}</text>`,
    );
    out.push(bar("compute", x1, cy, COL_W - VALUE_W - 6, r.compute, t));
    out.push(value(x1 + COL_W, cy, r.compute == null ? "n/a" : `${Math.round(r.compute)}%`, t, r.compute == null));
    out.push(bar("memory", x2, cy, COL_W - MEM_VALUE_W - 6, r.memory, t));
    out.push(
      value(
        x2 + COL_W,
        cy,
        r.memory == null ? "n/a" : (r.memoryText ?? `${Math.round(r.memory)}%`),
        t,
        r.memory == null,
      ),
    );
  });

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" ` +
    `font-family="${FONT}" style="font-variant-numeric: tabular-nums">${out.join("")}</svg>`;
  const alt = opts.title ?? "Utilization";
  return `![${alt}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

function bar(kind: Kind, x: number, cy: number, w: number, pct: number | null, t: Theme): string {
  const y = cy - BAR_H / 2;
  const r = BAR_H / 2;
  const track = `<rect x="${x}" y="${y}" width="${w}" height="${BAR_H}" rx="${r}" fill="${t.track}" />`;
  if (pct == null || !Number.isFinite(pct)) {
    // No reading: a dashed outline instead of an empty track, so it can't be
    // mistaken for an idle (0%) device.
    return `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${BAR_H - 1}" rx="${r}" fill="none" stroke="${t.muted}" stroke-dasharray="3 3" />`;
  }
  const p = Math.max(0, Math.min(100, pct));
  // Keep a visible sliver for small non-zero values.
  const fw = p === 0 ? 0 : Math.max(BAR_H, (w * p) / 100);
  return `${track}${fw ? `<rect x="${x}" y="${y}" width="${fw}" height="${BAR_H}" rx="${r}" fill="${fill(kind, p)}" />` : ""}`;
}

function value(xRight: number, cy: number, text: string, t: Theme, muted: boolean): string {
  return `<text x="${xRight}" y="${cy + 4}" font-size="12" text-anchor="end" fill="${muted ? t.muted : t.text}">${esc(text)}</text>`;
}

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---------- generic list chart (queue / dependencies / freeing jobs) ----------
//
// The pending job's "what is it waiting for" view, drawn the same way: sections
// of rows, each row = job id · user · one bar · a value · a muted extra.
//
//   AHEAD IN QUEUE · PRIORITY
//   61990   alice    ██████████████████░░  23,412    in 21h
//   62046   bob      ████████░░░░░░░░░░░░  11,144    in 2h
//   61987   you      ███████░░░░░░░░░░░░░  10,266    in 22h   ← highlighted
//
// What the bar means is section-specific (priority relative to the top of the
// queue, or how far a running job is through its time limit); the section title
// says which.

export type ListTone = "green" | "blue" | "orange" | "purple" | "grey";

export type ListRow = {
  id: string;
  sub?: string; // usually the owner
  fraction: number | null; // 0..1; null draws a dashed "no value" outline
  extraFraction?: number; // 0..1, a lighter segment stacked after `fraction` (e.g. QoS on top of fairshare)
  tone: ListTone;
  value: string;
  extra?: string;
  highlight?: boolean; // the job you're looking at
};

export type ListSection = { title: string; rows: ListRow[]; more?: number };

export const TONES: Record<ListTone, string> = {
  green: "#30D158",
  blue: "#0A84FF",
  orange: "#FF9F0A",
  purple: "#BF5AF2",
  grey: "#8E8E93",
};

const L = { sub: 74, bar: 150, barW: 140, value: 360, extra: W };
const SECTION_HEAD = 22;
const SECTION_GAP = 10;
const MORE_H = 18;

export function listChart(sections: ListSection[], opts: { appearance: "light" | "dark"; title?: string }): string {
  const t = THEMES[opts.appearance];
  const out: string[] = [];
  let y = 0;
  sections
    .filter((s) => s.rows.length)
    .forEach((s, si) => {
      if (si > 0) y += SECTION_GAP;
      out.push(
        `<text x="0" y="${y + 14}" font-size="11" fill="${t.muted}" font-weight="500" letter-spacing="0.3">${esc(s.title.toUpperCase())}</text>`,
      );
      y += SECTION_HEAD;
      s.rows.forEach((r, ri) => {
        // "+N more" sits just above a trailing highlighted row (your own job),
        // so the gap in the ranking is visible where it actually is.
        const beforeHighlight = r.highlight && ri === s.rows.length - 1;
        if (beforeHighlight && s.more) {
          out.push(`<text x="0" y="${y + 12}" font-size="11" fill="${t.muted}">⋯ ${s.more} more</text>`);
          y += MORE_H;
        }
        out.push(listRow(r, y, t));
        y += ROW_H;
      });
      if (s.more && !s.rows.some((r) => r.highlight)) {
        out.push(`<text x="0" y="${y + 12}" font-size="11" fill="${t.muted}">⋯ ${s.more} more</text>`);
        y += MORE_H;
      }
    });
  const height = y + 4;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" ` +
    `font-family="${FONT}" style="font-variant-numeric: tabular-nums">${out.join("")}</svg>`;
  return `![${opts.title ?? "Queue"}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

function listRow(r: ListRow, y: number, t: Theme): string {
  const cy = y + ROW_H / 2;
  const parts: string[] = [];
  if (r.highlight) {
    parts.push(
      `<rect x="-2" y="${y + 1}" width="${W + 4}" height="${ROW_H - 2}" rx="6" fill="${TONES[r.tone]}" fill-opacity="0.14" />`,
    );
  }
  parts.push(
    `<text x="4" y="${cy + 4}" font-size="12" font-weight="600" fill="${t.text}">${esc(clip(r.id, 11))}</text>`,
  );
  if (r.sub)
    parts.push(`<text x="${L.sub}" y="${cy + 4}" font-size="12" fill="${t.muted}">${esc(clip(r.sub, 11))}</text>`);

  const by = cy - BAR_H / 2;
  if (r.fraction == null || !Number.isFinite(r.fraction)) {
    parts.push(
      `<rect x="${L.bar + 0.5}" y="${by + 0.5}" width="${L.barW - 1}" height="${BAR_H - 1}" rx="${BAR_H / 2}" fill="none" stroke="${t.muted}" stroke-dasharray="3 3" />`,
    );
  } else {
    const f = Math.max(0, Math.min(1, r.fraction));
    const fw = f === 0 ? 0 : Math.max(BAR_H, L.barW * f);
    parts.push(
      `<rect x="${L.bar}" y="${by}" width="${L.barW}" height="${BAR_H}" rx="${BAR_H / 2}" fill="${t.track}" />`,
    );
    // Stacked segment first, as one longer pill underneath, so the main segment's
    // rounded end sits on top of it.
    const g = Math.max(0, Math.min(1 - f, r.extraFraction ?? 0));
    if (g > 0) {
      const tw = Math.max(BAR_H, L.barW * (f + g));
      parts.push(
        `<rect x="${L.bar}" y="${by}" width="${tw}" height="${BAR_H}" rx="${BAR_H / 2}" fill="${TONES[r.tone]}" fill-opacity="0.4" />`,
      );
    }
    if (fw) {
      parts.push(
        `<rect x="${L.bar}" y="${by}" width="${fw}" height="${BAR_H}" rx="${BAR_H / 2}" fill="${TONES[r.tone]}" />`,
      );
    }
  }
  parts.push(
    `<text x="${L.value}" y="${cy + 4}" font-size="12" text-anchor="end" fill="${t.text}" font-weight="${r.highlight ? 600 : 400}">${esc(r.value)}</text>`,
  );
  if (r.extra) {
    parts.push(
      `<text x="${L.extra - 4}" y="${cy + 4}" font-size="11" text-anchor="end" fill="${t.muted}">${esc(clip(r.extra, 18))}</text>`,
    );
  }
  return parts.join("");
}

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// Wrap a finished <svg> body as a markdown image (base64 data URI, which Raycast
// renders inline). Shared so every chart in the extension embeds the same way.
export function svgImage(inner: string, width: number, height: number, alt: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
    `font-family="${FONT}" style="font-variant-numeric: tabular-nums">${inner}</svg>`;
  return `![${alt}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

// "Where am I in line?" — one tile per job competing in the partition, in
// priority order from the front (left) to the back: jobs ahead blue, this job
// solid purple ("you"), the owner's other jobs purple-outlined wherever they
// sit, jobs behind grey. Under each tile its estimated start ("3h", "1d").
// Long queues are elided to a dashed "+N" tile on either side (with how many
// of those are yours), so the strip stays one line.
export type StripJob = { mine: boolean; start: string };

export function queueStrip(opts: {
  ahead: StripJob[];
  behind: StripJob[];
  self?: string; // label under this job's tile
  mineLabel?: string; // legend for the owner's other jobs
  appearance: "light" | "dark";
}): string {
  const t = THEMES[opts.appearance];
  const MAX_AHEAD = 9;
  const MAX_BEHIND = 4;
  type Tile = { kind: "ahead" | "you" | "behind" | "more"; job?: StripJob; n?: number; mine?: number };
  const more = (jobs: StripJob[]): Tile => ({ kind: "more", n: jobs.length, mine: jobs.filter((j) => j.mine).length });
  const tiles: Tile[] = [];
  const { ahead, behind } = opts;
  if (ahead.length > MAX_AHEAD) {
    const cut = ahead.length - (MAX_AHEAD - 1);
    tiles.push(more(ahead.slice(0, cut)), ...ahead.slice(cut).map((job): Tile => ({ kind: "ahead", job })));
  } else tiles.push(...ahead.map((job): Tile => ({ kind: "ahead", job })));
  tiles.push({ kind: "you" });
  if (behind.length > MAX_BEHIND) {
    const keep = MAX_BEHIND - 1;
    tiles.push(...behind.slice(0, keep).map((job): Tile => ({ kind: "behind", job })), more(behind.slice(keep)));
  } else tiles.push(...behind.map((job): Tile => ({ kind: "behind", job })));

  const size = 26;
  const gap = 6;
  const top = 20;
  const width = Math.max(W, tiles.length * (size + gap));
  const out: string[] = [
    `<text x="0" y="11" font-size="11" fill="${t.muted}" font-weight="500" letter-spacing="0.3">FRONT OF THE LINE · EST. START</text>`,
  ];
  const legend = opts.mineLabel ?? "your jobs";
  if (tiles.some((x) => x.job?.mine || x.mine)) {
    out.push(
      `<rect x="${width - 18 - legend.length * 6}" y="2" width="11" height="11" rx="3" fill="${TONES.purple}" fill-opacity="0.25" stroke="${TONES.purple}" stroke-width="1.5" />`,
      `<text x="${width}" y="11" font-size="11" text-anchor="end" fill="${t.muted}">${esc(legend)}</text>`,
    );
  }
  const label = (x: number, s: string, color: string, weight = 400) =>
    `<text x="${x + size / 2}" y="${top + size + 14}" font-size="10" font-weight="${weight}" text-anchor="middle" fill="${color}">${esc(s)}</text>`;
  tiles.forEach((tile, i) => {
    const x = i * (size + gap);
    if (tile.kind === "more") {
      out.push(
        `<rect x="${x + 0.5}" y="${top + 0.5}" width="${size - 1}" height="${size - 1}" rx="6" fill="none" stroke="${tile.mine ? TONES.purple : t.muted}" stroke-dasharray="3 3" />`,
        `<text x="${x + size / 2}" y="${top + size / 2 + 4}" font-size="10" text-anchor="middle" fill="${t.muted}">+${tile.n}</text>`,
      );
      if (tile.mine) out.push(label(x, `${tile.mine} mine`, TONES.purple));
      return;
    }
    if (tile.kind === "you") {
      out.push(
        `<rect x="${x}" y="${top}" width="${size}" height="${size}" rx="6" fill="${TONES.purple}" />`,
        label(x, opts.self ?? "you", t.text, 700),
      );
      return;
    }
    const base = tile.kind === "ahead" ? TONES.blue : t.track;
    if (tile.job?.mine) {
      out.push(
        `<rect x="${x + 1}" y="${top + 1}" width="${size - 2}" height="${size - 2}" rx="6" fill="${TONES.purple}" fill-opacity="0.25" stroke="${TONES.purple}" stroke-width="2" />`,
      );
    } else {
      out.push(`<rect x="${x}" y="${top}" width="${size}" height="${size}" rx="6" fill="${base}" />`);
    }
    if (tile.job?.start) out.push(label(x, tile.job.start, t.muted));
  });
  return svgImage(out.join(""), width, top + size + 20, "Queue");
}
