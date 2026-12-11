// The right-hand side of job and node rows in the list ("overview") views, as
// icons + numbers rather than labelled text. List rows carry GPU figures only —
// CPU and RAM belong to the detail pages. One visual vocabulary everywhere:
//
//   ring                 GPU compute — job: live utilization (green/orange);
//                        node: GPUs allocated (red all / yellow some / green none)
//   fill bar (blue/red)  GPU memory (VRAM) in use
//   ring (grey)          time limit used; the text says what's *left*
//   hourglass            pending: when it's expected to start
//
// Each fact appears once per row; the words live in tooltips. Lives apart from
// format.ts because it needs Icon / getProgressIcon, which the fixture exporter's
// @raycast stubs don't provide.

import { Color, Icon, environment, type Image, type List } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import type { JobUsage } from "./job-usage";
import type { SlurmNode } from "./slurm";
import type { DashboardGpu, DashboardNode } from "./gpu-dashboard";
import {
  cleanReason,
  explainPendingReason,
  formatDuration,
  formatGpuAlloc,
  formatMemTres,
  formatRelative,
  formatSlurmClock,
  gpuCountFromGres,
  gpuCountFromTres,
  nodeStateColor,
  notableNodeState,
  parseSlurmDateTime,
  parseSlurmDurationSeconds,
} from "./format";

type Accessory = List.Item.Accessory;
// Raycast draws an accessory icon about two characters wide; fitSubtitleToRow
// budgets on these strings.
const ICON_W = "  ";

export const gpuColor = (pct: number) => (pct < 30 ? Color.Orange : Color.Green);
export const memColor = (pct: number) => (pct >= 90 ? Color.Red : Color.Blue);

const pct = (v: number) => `${Math.round(v)}%`;

// A vertical bar filling from the bottom — memory, as opposed to the compute
// ring. Same construction as getProgressIcon (a data: SVG), but with literal
// colours: an SVG body can't resolve Raycast's dynamic Color names.
export function fillIcon(pctValue: number | null): Image.ImageLike {
  const full = pctValue != null && pctValue >= 90;
  const fg = full ? "#FF453A" : "#0A84FF";
  const bg = environment.appearance === "light" ? "black" : "white";
  const frac = Math.max(0, Math.min(1, (pctValue ?? 0) / 100));
  const innerH = 76;
  const h = Math.round(innerH * frac);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="100px" height="100px">` +
    `<rect x="27" y="6" width="46" height="88" rx="10" fill="${bg}" fill-opacity="0.1" stroke="${fg}" stroke-opacity="0.55" stroke-width="5"/>` +
    (h > 0 ? `<rect x="33" y="${12 + innerH - h}" width="34" height="${h}" rx="5" fill="${fg}"/>` : "") +
    `</svg>`;
  return { source: `data:image/svg+xml,${encodeURIComponent(svg)}` };
}

// VRAM in use over the *allocated* GPUs (same rule as the dashboard's util).
export function allocatedVramPct(gpus: DashboardGpu[]): number | null {
  let used = 0;
  let total = 0;
  for (const g of gpus) {
    if (g.jobId == null || g.memUsedMiB == null || !g.memTotalMiB) continue;
    used += g.memUsedMiB;
    total += g.memTotalMiB;
  }
  return total ? (used / total) * 100 : null;
}

function gpuUtilAccessory(util: number, tooltip: string): [Accessory, string] {
  return [
    {
      icon: getProgressIcon(Math.min(1, util / 100), gpuColor(util)),
      text: { value: pct(util), color: gpuColor(util) },
      tooltip,
    },
    ICON_W + pct(util),
  ];
}

function vramAccessory(vram: number | null, text: string, tooltip: string): [Accessory, string] {
  return [
    {
      icon: fillIcon(vram),
      text: { value: text, color: vram != null ? memColor(vram) : Color.Blue },
      tooltip,
    },
    ICON_W + text,
  ];
}

export type JobRowInput = {
  state: string;
  elapsed: string;
  timeLimit: string;
  cpus: string;
  tres: string;
  partition?: string;
  user?: string;
  userColor?: Color;
  reason?: string;
  usage?: JobUsage | null;
  // Pending: Slurm's estimated start (squeue %S, from the queue snapshot).
  estStart?: string | null;
  // Replaces the pending-reason chip when given (e.g. queue position).
  queueTag?: { value: string; tooltip: string; color?: Color } | null;
  extraTags?: { value: string; tooltip: string }[];
};

// owner · pending reason or queue standing · allocation · GPU · VRAM · time left / to start
export function jobRowAccessories(job: JobRowInput): { accessories: Accessory[]; texts: string[] } {
  const accessories: Accessory[] = [];
  const texts: string[] = [];
  const add = ([a, text]: [Accessory, string]) => {
    accessories.push(a);
    texts.push(text);
  };

  if (job.user) add([{ tag: { value: job.user, color: job.userColor ?? Color.Blue }, tooltip: "Owner" }, job.user]);

  const pending = job.state.toUpperCase().startsWith("PENDING");
  if (pending) {
    const reason = cleanReason(job.reason);
    if (job.queueTag) {
      add([
        {
          tag: { value: job.queueTag.value, color: job.queueTag.color ?? Color.Yellow },
          tooltip: `${job.queueTag.tooltip}${reason ? ` · ${reason}` : ""}`,
        },
        job.queueTag.value,
      ]);
    } else if (reason) {
      add([
        { tag: { value: reason, color: Color.Yellow }, tooltip: explainPendingReason(reason) ?? "Pending" },
        reason,
      ]);
    }
  }

  for (const t of job.extraTags ?? [])
    add([{ tag: { value: t.value, color: Color.SecondaryText }, tooltip: t.tooltip }, t.value]);

  const gpu = formatGpuAlloc(job.tres);
  const alloc = gpu ?? (job.cpus ? `${job.cpus} CPU` : "");
  if (alloc) {
    const detail = [gpu, `${job.cpus} CPU`, formatMemTres(job.tres), job.partition].filter(Boolean).join(" · ");
    add([{ text: alloc, tooltip: detail }, alloc]);
  }

  const u = job.usage;
  if (u?.gpu != null) add(gpuUtilAccessory(u.gpu, `GPU utilization ${pct(u.gpu)}`));
  if (u?.vram != null || u?.vramText) {
    add(
      vramAccessory(
        u.vram ?? null,
        u.vram != null ? pct(u.vram) : (u.vramText ?? ""),
        `GPU memory${u.vramText ? ` ${u.vramText}` : ""}`,
      ),
    );
  }

  add(pending ? startAccessory(job) : remainingAccessory(job));
  return { accessories, texts };
}

// Running: what's left until the time limit, ring = share already used.
function remainingAccessory(job: JobRowInput): [Accessory, string] {
  const el = parseSlurmDurationSeconds(job.elapsed);
  const lim = parseSlurmDurationSeconds(job.timeLimit);
  const tooltip = `Running ${formatSlurmClock(job.elapsed)} of ${formatSlurmClock(job.timeLimit)}`;
  if (el == null || !lim) {
    return [
      { icon: { source: Icon.Clock, tintColor: Color.SecondaryText }, text: "no limit", tooltip },
      ICON_W + "no limit",
    ];
  }
  const frac = Math.min(1, el / lim);
  const text = `${formatDuration(Math.max(0, lim - el))} left`;
  return [{ icon: getProgressIcon(frac, frac >= 0.9 ? Color.Red : Color.SecondaryText), text, tooltip }, ICON_W + text];
}

// Pending: when Slurm expects it to start ("in 3h 12m"), "—" until it has an estimate.
function startAccessory(job: JobRowInput): [Accessory, string] {
  const start = job.estStart ? parseSlurmDateTime(job.estStart) : null;
  const limit = `limit ${formatSlurmClock(job.timeLimit)}`;
  let text = "—";
  if (start) text = start.getTime() - Date.now() < 60_000 ? "soon" : formatRelative(start);
  return [
    {
      icon: { source: Icon.Hourglass, tintColor: start ? Color.Yellow : Color.SecondaryText },
      text,
      tooltip: start ? `Estimated start · ${limit}` : `Start not estimated yet · ${limit}`,
    },
    ICON_W + text,
  ];
}

// Node rows (HPC Util and its drill-down): notable state · GPUs · GPU memory.
// The state chip only appears when the coloured circle can't say it (drain,
// down, …), with the full compound state — see notableNodeState. CPU-only
// nodes carry no usage chips: CPU and RAM live on the detail pages.
export function nodeAccessories(n: SlurmNode, dash?: DashboardNode | null): Accessory[] {
  const out: Accessory[] = [];
  if (notableNodeState(n.state)) {
    out.push({ tag: { value: n.state.toUpperCase(), color: nodeStateColor(n.state) }, tooltip: n.reason || "State" });
    if (n.cpuAlloc === 0) return out;
  }
  out.push(
    ...gpuAccessories({
      gpuTotal: gpuCountFromGres(n.gres),
      gpuAlloc: gpuCountFromTres(n.allocTres) || gpuCountFromGres(n.gresUsed),
      gpuUtil: dash?.utilPct ?? null,
      vram: dash ? allocatedVramPct(dash.gpus) : null,
    }),
  );
  return out;
}

// GPUs allocated (+ live util) · GPU memory in use — one node or a whole
// cluster (HPC Util's Overview row).
export function gpuAccessories(f: {
  gpuTotal: number;
  gpuAlloc: number;
  gpuUtil: number | null;
  vram: number | null;
}): Accessory[] {
  if (!f.gpuTotal) return [];
  const { gpuAlloc: alloc, gpuTotal: total, gpuUtil: util } = f;
  // Coloured by availability, not utilization: red = every GPU taken, yellow =
  // some free, green = all free. The ring's fill says how many are taken.
  const color = alloc >= total ? Color.Red : alloc > 0 ? Color.Yellow : Color.Green;
  const out: Accessory[] = [
    {
      icon: getProgressIcon(alloc / total, color),
      text: { value: util != null && alloc ? `${alloc}/${total} · ${pct(util)}` : `${alloc}/${total}`, color },
      tooltip: `GPUs allocated ${alloc} of ${total}${util != null ? ` · utilization ${pct(util)}` : ""}`,
    },
  ];
  if (f.vram != null && alloc) out.push(vramAccessory(f.vram, pct(f.vram), "GPU memory in use (allocated GPUs)")[0]);
  return out;
}
