// Inline SVG charts for the node views (HPC Util overview, HPC Info shape
// detail), in the same visual language as util-chart.ts: 460 px wide, rounded
// 10 px bars, muted uppercase section titles, light/dark from the panel.
//
//                CPU LOAD        MEMORY          GPU
//   all          ██████░░  54%   ████░░░░  41%   ▮▮▮▮▮▮▯▯  31/40 · 87%
//   ───────────────────────────────────────────────────────────────────
//   gpu01        ███████░  72%   █████░░░  64%   ▮▮▮▮▮▮▮▯  7/8 · 91%
//   gpu02        …
//
// Everything is sized to fit one Detail screen without scrolling: rows shrink
// (26 → 20 → 16 px) before they overflow, and a cluster too large for one row
// per node falls back to one row per node *shape* plus a state strip with one
// tile per node — which scales to thousands of nodes.
//
// GPUs are drawn as discrete cells, one per device, coloured by availability
// like the list rows' GPU ring: allocated cells red when the row has every GPU
// taken, yellow when only some are; a row with none taken shows all cells
// green. Live utilization stays in the value text ("7/8 · 78%").

import { THEMES, TONES, esc, svgImage, type Theme } from "./util-chart";
import type { SlurmNode } from "./slurm";
import type { DashboardNode } from "./gpu-dashboard";
import { formatGpuShape, gpuCountFromGres, gpuCountFromTres, gpuModelFromGres } from "./format";

const W = 460;
const LABEL_W = 92;
const COL_GAP = 14;
const HEAD_H = 22;
const SECTION_GAP = 10;
const MORE_H = 18;
// Height budget for one chart: what a Detail panel shows under a ### heading
// before it starts to scroll.
export const CHART_BUDGET = 330;

type Appearance = "light" | "dark";

// ---------- node state ----------

export type StateKind = "idle" | "mixed" | "allocated" | "drain" | "down" | "reserved" | "other";

const STATE_ORDER: StateKind[] = ["allocated", "mixed", "idle", "reserved", "drain", "down", "other"];

// Same precedence as format.ts's nodeStateColor (red wins over everything), so
// a node's tile and its list row's circle always agree.
export function stateKind(state: string): StateKind {
  const s = state.toLowerCase();
  if (s.includes("down") || s.includes("fail") || s.includes("not_responding")) return "down";
  if (s.includes("drain")) return "drain";
  if (s.includes("alloc")) return "allocated";
  if (s.includes("mix")) return "mixed";
  if (s.includes("idle")) return "idle";
  if (s.includes("reserved") || s.includes("maint")) return "reserved";
  return "other";
}

export const STATE_TONE: Record<StateKind, string> = {
  idle: TONES.green,
  mixed: TONES.purple,
  allocated: TONES.blue,
  drain: "#FF453A",
  down: "#FF453A",
  reserved: TONES.orange,
  other: TONES.grey,
};

export function stateCounts(nodes: SlurmNode[]): { kind: StateKind; count: number }[] {
  const m = new Map<StateKind, number>();
  for (const n of nodes) m.set(stateKind(n.state), (m.get(stateKind(n.state)) ?? 0) + 1);
  return STATE_ORDER.filter((k) => m.has(k)).map((k) => ({ kind: k, count: m.get(k)! }));
}

// ---------- per-node figures ----------

export type Mode = "load" | "alloc"; // HPC Util shows live load, HPC Info what the scheduler has handed out

export type NodeFigures = {
  cpu: number | null; // fraction; load mode may exceed 1 (oversubscribed)
  cpuText: string;
  mem: number | null;
  memText: string;
  gpuTotal: number;
  gpuAlloc: number;
  gpuUtil: number | null; // mean over allocated GPUs (dashboard), percent
  gpuCells: (number | null | "alloc")[]; // per device: util % (telemetry), "alloc" (no telemetry), null = free
};

export function gpuTotalOf(n: SlurmNode): number {
  return gpuCountFromGres(n.gres);
}

export function gpuAllocOf(n: SlurmNode): number {
  return gpuCountFromTres(n.allocTres) || gpuCountFromGres(n.gresUsed);
}

export function nodeFigures(n: SlurmNode, mode: Mode, dash?: DashboardNode | null): NodeFigures {
  const gpuTotal = gpuTotalOf(n);
  const gpuAlloc = Math.min(gpuTotal, gpuAllocOf(n));
  let cpu: number | null;
  let cpuText: string;
  let mem: number | null;
  if (mode === "load") {
    cpu = n.cpuLoad != null && n.cpuTot ? n.cpuLoad / n.cpuTot : null;
    cpuText = cpu == null ? "n/a" : `${Math.round(cpu * 100)}%`;
    mem = n.realMemoryMB ? Math.max(0, n.realMemoryMB - n.freeMemoryMB) / n.realMemoryMB : null;
  } else {
    cpu = n.cpuTot ? n.cpuAlloc / n.cpuTot : null;
    cpuText = `${n.cpuAlloc}/${n.cpuTot}`;
    mem = n.realMemoryMB ? n.allocMemoryMB / n.realMemoryMB : null;
  }
  const memText = mem == null ? "n/a" : `${Math.round(mem * 100)}%`;

  // Allocated devices first so the cells read as a bar.
  let gpuCells: NodeFigures["gpuCells"];
  const live = dash && dash.gpus.length ? dash : null;
  if (live) {
    const sorted = [...live.gpus].sort(
      (a, b) => Number(b.jobId != null) - Number(a.jobId != null) || a.index - b.index,
    );
    gpuCells = sorted.map((g) => (g.jobId != null ? (g.util ?? "alloc") : null));
  } else {
    gpuCells = Array.from({ length: gpuTotal }, (_, i) => (i < gpuAlloc ? "alloc" : null));
  }
  return {
    cpu,
    cpuText,
    mem,
    memText,
    gpuTotal: live ? Math.max(gpuTotal, live.gpusTotal) : gpuTotal,
    gpuAlloc: live ? live.gpusAllocated : gpuAlloc,
    gpuUtil: live ? live.utilPct : null,
    gpuCells,
  };
}

// Sum of a set of nodes, weighted the way a cluster total should be: CPU and
// memory by capacity, GPU utilization over allocated devices only (the
// dashboard's own arithmetic).
export function aggregateFigures(figs: NodeFigures[], nodes: SlurmNode[], mode: Mode): NodeFigures {
  let cpuNum = 0;
  let cpuDen = 0;
  let memNum = 0;
  let memDen = 0;
  nodes.forEach((n) => {
    if (mode === "load") {
      if (n.cpuLoad != null && n.cpuTot) {
        cpuNum += n.cpuLoad;
        cpuDen += n.cpuTot;
      }
      memNum += Math.max(0, n.realMemoryMB - n.freeMemoryMB);
    } else {
      cpuNum += n.cpuAlloc;
      cpuDen += n.cpuTot;
      memNum += n.allocMemoryMB;
    }
    memDen += n.realMemoryMB;
  });
  const cpu = cpuDen ? cpuNum / cpuDen : null;
  const mem = memDen ? memNum / memDen : null;
  let gpuTotal = 0;
  let gpuAlloc = 0;
  let utilSum = 0;
  let utilN = 0;
  const cells: NodeFigures["gpuCells"] = [];
  for (const f of figs) {
    gpuTotal += f.gpuTotal;
    gpuAlloc += f.gpuAlloc;
    for (const c of f.gpuCells) {
      cells.push(c);
      if (typeof c === "number") {
        utilSum += c;
        utilN++;
      }
    }
  }
  cells.sort((a, b) => rankCell(a) - rankCell(b));
  return {
    cpu,
    // Percent even in alloc mode: a cluster's "5760/7680" would not fit the column.
    cpuText: cpu == null ? "n/a" : `${Math.round(cpu * 100)}%`,
    mem,
    memText: mem == null ? "n/a" : `${Math.round(mem * 100)}%`,
    gpuTotal,
    gpuAlloc,
    gpuUtil: utilN ? utilSum / utilN : null,
    gpuCells: cells,
  };
}

function rankCell(c: number | null | "alloc"): number {
  if (c == null) return 2;
  return c === "alloc" ? 1 : 0;
}

// ---------- chart rows ----------

type Row = { label: string; figs: NodeFigures; tone?: string; strong?: boolean };

type Geometry = { rowH: number; barH: number; font: number };
const SIZES: Geometry[] = [
  { rowH: 26, barH: 10, font: 12 },
  { rowH: 20, barH: 8, font: 12 },
  { rowH: 16, barH: 6, font: 11 },
];

type Columns = { cpu: [number, number]; mem: [number, number]; gpu: [number, number] | null };

function columns(withGpu: boolean): Columns {
  const avail = W - LABEL_W;
  if (!withGpu) {
    const cw = (avail - COL_GAP) / 2;
    return { cpu: [LABEL_W, cw], mem: [LABEL_W + cw + COL_GAP, cw], gpu: null };
  }
  const cpuW = 104;
  const memW = 96;
  const gpuW = avail - cpuW - memW - 2 * COL_GAP;
  return {
    cpu: [LABEL_W, cpuW],
    mem: [LABEL_W + cpuW + COL_GAP, memW],
    gpu: [LABEL_W + cpuW + memW + 2 * COL_GAP, gpuW],
  };
}

const VALUE_W = { cpu: 50, mem: 34, gpu: 66 };

function cpuTone(f: number, mode: Mode): string {
  if (mode === "load") return f > 1 ? "#FF453A" : f > 0.7 ? TONES.orange : TONES.green;
  return TONES.blue;
}

function memTone(f: number): string {
  return f >= 0.95 ? "#FF453A" : TONES.blue;
}

function renderRow(r: Row, y: number, cols: Columns, g: Geometry, t: Theme, mode: Mode): string {
  const cy = y + g.rowH / 2;
  const ty = cy + g.font / 3;
  const out: string[] = [];
  if (r.tone) {
    out.push(`<circle cx="4" cy="${cy}" r="3.5" fill="${r.tone}" />`);
  }
  out.push(
    `<text x="${r.tone ? 14 : 0}" y="${ty}" font-size="${g.font}" fill="${t.text}" font-weight="${r.strong ? 700 : 600}">${esc(clip(r.label, r.tone ? 13 : 15))}</text>`,
  );
  const f = r.figs;
  out.push(
    bar(cols.cpu[0], cy, cols.cpu[1] - VALUE_W.cpu - 6, f.cpu, f.cpu == null ? "" : cpuTone(f.cpu, mode), g, t),
    text(cols.cpu[0] + cols.cpu[1], ty, f.cpuText, g, t, f.cpu == null),
    bar(cols.mem[0], cy, cols.mem[1] - VALUE_W.mem - 6, f.mem, f.mem == null ? "" : memTone(f.mem), g, t),
    text(cols.mem[0] + cols.mem[1], ty, f.memText, g, t, f.mem == null),
  );
  if (cols.gpu && f.gpuTotal > 0) {
    const [x, w] = cols.gpu;
    out.push(cells(x, cy, w - VALUE_W.gpu - 6, f.gpuCells, availabilityTone(f.gpuAlloc, f.gpuTotal), g, t));
    const util = mode === "load" && f.gpuUtil != null ? ` · ${Math.round(f.gpuUtil)}%` : "";
    out.push(text(x + w, ty, `${f.gpuAlloc}/${f.gpuTotal}${util}`, g, t, false));
  }
  return out.join("");
}

function bar(x: number, cy: number, w: number, frac: number | null, tone: string, g: Geometry, t: Theme): string {
  const y = cy - g.barH / 2;
  const r = g.barH / 2;
  if (frac == null || !Number.isFinite(frac)) {
    return `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${g.barH - 1}" rx="${r}" fill="none" stroke="${t.muted}" stroke-dasharray="3 3" />`;
  }
  const p = Math.max(0, Math.min(1, frac));
  const fw = p === 0 ? 0 : Math.max(g.barH, w * p);
  return (
    `<rect x="${x}" y="${y}" width="${w}" height="${g.barH}" rx="${r}" fill="${t.track}" />` +
    (fw ? `<rect x="${x}" y="${y}" width="${fw}" height="${g.barH}" rx="${r}" fill="${tone}" />` : "")
  );
}

// One cell per GPU while they fit legibly; past that, a continuous bar split
// into the same colour runs.
// Red = every GPU allocated, yellow = some, green = none (all cells lit).
const GPU_FULL = "#FF453A";
const GPU_SOME = "#FFD60A";
function availabilityTone(alloc: number, total: number): string {
  return alloc >= total ? GPU_FULL : alloc > 0 ? GPU_SOME : TONES.green;
}

function cells(
  x: number,
  cy: number,
  w: number,
  cs: NodeFigures["gpuCells"],
  tone: string,
  g: Geometry,
  t: Theme,
): string {
  const allFree = cs.every((c) => c == null);
  const cellTone = (c: number | null | "alloc") => (allFree || c != null ? tone : t.track);
  const n = cs.length;
  if (!n) return "";
  const gap = 2;
  const cw = (w - gap * (n - 1)) / n;
  const y = cy - g.barH / 2;
  if (cw >= 3) {
    return cs
      .map((c, i) => {
        const cx = x + i * (cw + gap);
        return `<rect x="${cx.toFixed(1)}" y="${y}" width="${cw.toFixed(1)}" height="${g.barH}" rx="${Math.min(2.5, cw / 2)}" fill="${cellTone(c)}" />`;
      })
      .join("");
  }
  const out = [`<rect x="${x}" y="${y}" width="${w}" height="${g.barH}" rx="${g.barH / 2}" fill="${t.track}" />`];
  const unit = w / n;
  let i = 0;
  const parts: string[] = [];
  while (i < n) {
    const run = cellTone(cs[i]);
    let j = i;
    while (j < n && cellTone(cs[j]) === run) j++;
    if (run !== t.track)
      parts.push(`<rect x="${x + i * unit}" y="${y}" width="${(j - i) * unit}" height="${g.barH}" fill="${run}" />`);
    i = j;
  }
  // Clip the runs to the rounded track.
  const id = `c${Math.round(x)}${Math.round(cy)}`;
  out.push(
    `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${g.barH}" rx="${g.barH / 2}" /></clipPath>`,
    `<g clip-path="url(#${id})">${parts.join("")}</g>`,
  );
  return out.join("");
}

function text(xRight: number, y: number, s: string, g: Geometry, t: Theme, muted: boolean): string {
  return `<text x="${xRight}" y="${y}" font-size="${g.font}" text-anchor="end" fill="${muted ? t.muted : t.text}">${esc(s)}</text>`;
}

function title(x: number, y: number, s: string, t: Theme, anchor = "start"): string {
  return `<text x="${x}" y="${y}" font-size="11" fill="${t.muted}" font-weight="500" letter-spacing="0.3" text-anchor="${anchor}">${esc(s.toUpperCase())}</text>`;
}

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// ---------- state strip ----------

// One tile per node, coloured by state, with a legend in the title row. Tile
// size is the largest that keeps the strip within `maxH`.
function stateStrip(nodes: SlurmNode[], y0: number, t: Theme, maxH: number): { svg: string; height: number } {
  const out: string[] = [title(0, y0 + 14, `Nodes · ${nodes.length}`, t)];
  // Legend, laid out right to left (≈6.4 px per character at 11 px).
  let lx = W;
  const counts = stateCounts(nodes);
  for (let i = counts.length - 1; i >= 0; i--) {
    const c = counts[i];
    const label = `${c.count} ${c.kind}`;
    out.push(`<text x="${lx}" y="${y0 + 14}" font-size="11" text-anchor="end" fill="${t.muted}">${esc(label)}</text>`);
    lx -= label.length * 6.6 + 9;
    out.push(`<circle cx="${lx + 3}" cy="${y0 + 10}" r="3" fill="${STATE_TONE[c.kind]}" />`);
    lx -= 10;
  }
  let y = y0 + HEAD_H;
  let s = 2;
  let gap = 1;
  for (const size of [14, 11, 8, 6, 4, 3, 2]) {
    const gp = size >= 6 ? 3 : 1;
    const per = Math.floor((W + gp) / (size + gp));
    if (Math.ceil(nodes.length / per) * (size + gp) <= maxH) {
      s = size;
      gap = gp;
      break;
    }
  }
  const per = Math.floor((W + gap) / (s + gap));
  nodes.forEach((n, i) => {
    const x = (i % per) * (s + gap);
    const yy = y + Math.floor(i / per) * (s + gap);
    out.push(
      `<rect x="${x}" y="${yy}" width="${s}" height="${s}" rx="${Math.min(3, s / 3)}" fill="${STATE_TONE[stateKind(n.state)]}" />`,
    );
  });
  y += Math.ceil(nodes.length / per) * (s + gap);
  return { svg: out.join(""), height: y - y0 };
}

// ---------- public charts ----------

export type ChartInput = {
  nodes: SlurmNode[];
  mode: Mode;
  appearance: Appearance;
  dash?: Record<string, DashboardNode> | null;
  totalLabel?: string; // label of the aggregate row; omit for no aggregate row
  budget?: number;
  title?: string;
};

// Column header + optional aggregate row + one row per node, shrinking rows
// to fit the budget. When even the smallest rows don't fit: a state strip, the
// aggregate, then one row per node shape (`groupByShape`) — or, if the nodes
// are all one shape (HPC Info's detail), as many node rows as fit and "⋯ N more".
export function nodesChart(input: ChartInput): string {
  const { nodes, mode, appearance } = input;
  const t = THEMES[appearance];
  const budget = input.budget ?? CHART_BUDGET;
  const figs = nodes.map((n) => nodeFigures(n, mode, input.dash?.[n.name]));
  const withGpu = figs.some((f) => f.gpuTotal > 0);
  const cols = columns(withGpu);
  const total = input.totalLabel ? aggregateFigures(figs, nodes, mode) : null;
  const totalH = (g: Geometry) => (total ? g.rowH + SECTION_GAP : 0);

  const rowsFor = (n: number, g: Geometry) => HEAD_H + totalH(g) + n * g.rowH + 4;
  const fit = SIZES.find((g) => rowsFor(nodes.length, g) <= budget);

  const out: string[] = [];
  let y = 0;
  let g: Geometry;
  let rows: Row[];
  let more = 0;

  if (fit) {
    g = fit;
    rows = nodes.map((n, i) => ({ label: n.name, figs: figs[i], tone: STATE_TONE[stateKind(n.state)] }));
  } else {
    const strip = stateStrip(nodes, 0, t, 46);
    out.push(strip.svg);
    y = strip.height + SECTION_GAP;
    const shapes = groupByShape(nodes, figs, mode);
    const left = budget - y;
    const fitShapes = shapes.length > 1 ? SIZES.find((gg) => rowsFor(shapes.length, gg) <= left) : undefined;
    if (fitShapes) {
      g = fitShapes;
      rows = shapes;
    } else {
      g = SIZES[1];
      const cap = Math.max(1, Math.floor((left - HEAD_H - totalH(g) - MORE_H - 4) / g.rowH));
      const source: Row[] =
        shapes.length > 1
          ? shapes
          : nodes.map((n, i) => ({ label: n.name, figs: figs[i], tone: STATE_TONE[stateKind(n.state)] }));
      rows = source.slice(0, cap);
      more = source.length - rows.length;
    }
  }

  out.push(
    title(cols.cpu[0], y + 14, mode === "load" ? "CPU load" : "CPU alloc", t),
    title(cols.mem[0], y + 14, mode === "load" ? "Memory" : "Mem alloc", t),
  );
  if (cols.gpu) out.push(title(cols.gpu[0], y + 14, mode === "load" ? "GPU" : "GPU alloc", t));
  y += HEAD_H;

  if (total && input.totalLabel) {
    out.push(renderRow({ label: input.totalLabel, figs: total, strong: true }, y, cols, g, t, mode));
    y += g.rowH;
    out.push(`<line x1="0" x2="${W}" y1="${y + SECTION_GAP / 2}" y2="${y + SECTION_GAP / 2}" stroke="${t.rule}" />`);
    y += SECTION_GAP;
  }
  for (const r of rows) {
    out.push(renderRow(r, y, cols, g, t, mode));
    y += g.rowH;
  }
  if (more > 0) {
    out.push(`<text x="0" y="${y + 13}" font-size="11" fill="${t.muted}">⋯ ${more} more</text>`);
    y += MORE_H;
  }
  return svgImage(out.join(""), W, y + 4, input.title ?? "Nodes");
}

// Nodes of identical hardware collapsed into one aggregate row, labelled by
// shape and count ("8× H100 ×12") — the readable unit on a large cluster.
function groupByShape(nodes: SlurmNode[], figs: NodeFigures[], mode: Mode): Row[] {
  const groups = new Map<string, { nodes: SlurmNode[]; figs: NodeFigures[] }>();
  nodes.forEach((n, i) => {
    const key = shapeKey(n);
    let gr = groups.get(key);
    if (!gr) groups.set(key, (gr = { nodes: [], figs: [] }));
    gr.nodes.push(n);
    gr.figs.push(figs[i]);
  });
  return [...groups.values()].map((gr) => ({
    label: `${shapeLabel(gr.nodes[0])} ×${gr.nodes.length}`,
    figs: aggregateFigures(gr.figs, gr.nodes, mode),
  }));
}

export function shapeKey(n: SlurmNode): string {
  return [n.cpuTot, n.realMemoryMB, gpuTotalOf(n), gpuModelFromGres(n.gres, n.features)].join("|");
}

export function shapeLabel(n: SlurmNode): string {
  const gpus = gpuTotalOf(n);
  return gpus ? formatGpuShape(gpus, gpuModelFromGres(n.gres, n.features)) : `${n.cpuTot} CPU`;
}
