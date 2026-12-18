// The CPU card: how busy, for how long, and which cores. Pure.
import { percent } from "../core/format";
import type { Point } from "../core/history";
import type { Cluster, Cpu } from "../core/snapshot";
import { type Card, type Fact, INNER_W, PAD, card, headline } from "./card";
import { CHART_H, CHART_Y, PARTS_Y } from "./cards";
import { f, text } from "./svg";
import { type ChartTheme, type Level, LEVEL_WORD } from "./theme";
import { timeline } from "./timeline";

export type CpuCard = {
  cpu: Cpu;
  history: Point[];
  lagMs: number;
  /** From sustained use, never from one reading: a short burst to 100% is normal. */
  level: Level;
  /** Up to two readings for the top right, such as temperature and clock speed. */
  facts?: Fact[];
};

export const CLUSTER_WORD: Record<Cluster, string> = {
  super: "Super",
  performance: "Performance",
  efficiency: "Efficiency",
};

/**
 * One column per core on a scale of 0 to 100, grouped by kind. Always the metric's own color: a busy core is doing its
 * job, so it is never drawn as a warning.
 */
function cores(t: ChartTheme, x: number, y: number, w: number, h: number, cpu: Cpu): string {
  const order: (Cluster | undefined)[] = ["super", "performance", "efficiency", undefined];
  const groups = order
    .map((cluster) => ({ cluster, list: cpu.cores.filter((c) => c.cluster === cluster) }))
    .filter((g) => g.list.length);
  if (!groups.length) return "";
  const n = cpu.cores.length;
  const groupGap = 28;
  const gap = n > 24 ? 2 : 6;
  // Columns fill the row edge to edge, so they line up with the chart above.
  const bar = (w - groupGap * (groups.length - 1) - gap * (n - groups.length)) / n;
  const colH = h - 20;
  let cx = x;
  return groups
    .map((g) => {
      const bars = g.list
        .map((c, i) => {
          const bx = cx + i * (bar + gap);
          const bh = Math.max(2, (colH * c.usage) / 100);
          const r = Math.min(4, bh, bar / 2);
          const top = y + colH - bh;
          return `<rect x="${f(bx)}" y="${f(y)}" width="${f(bar)}" height="${f(colH)}" rx="${f(Math.min(4, bar / 2))}" fill="${t.track}"/><path d="M${f(bx)} ${f(y + colH)}V${f(top + r)}Q${f(bx)} ${f(top)} ${f(bx + r)} ${f(top)}H${f(bx + bar - r)}Q${f(bx + bar)} ${f(top)} ${f(bx + bar)} ${f(top + r)}V${f(y + colH)}Z" fill="${t.accent}"/>`;
        })
        .join("");
      const usage = g.cluster && cpu.clusters[g.cluster];
      const name = g.cluster ? CLUSTER_WORD[g.cluster] : "Cores";
      const label = usage === undefined ? name : `${name} ${percent(usage)}`;
      const out = `${bars}${text(cx, y + h, label, { size: 12, fill: t.muted })}`;
      cx += g.list.length * (bar + gap) - gap + groupGap;
      return out;
    })
    .join("");
}

export function cpuCard(t: ChartTheme, c: CpuCard): Card {
  return card(
    t,
    c.cpu.cores.length ? 254 : PARTS_Y - 6,
    headline(t, {
      value: String(Math.round(c.cpu.usage)),
      unit: "%",
      note: `User ${percent(c.cpu.user)}, system ${percent(c.cpu.system)}`,
      level: c.level,
      facts: c.facts,
      fill: c.cpu.usage / 100,
    }) + cores(t, PAD, PARTS_Y - 4, INNER_W, 48, c.cpu),
    cpuAlt(c),

    timeline(t, PAD, CHART_Y, INNER_W, CHART_H, [{ points: c.history, color: t.accent }], {
      id: "tl",
      windowMs: 60_000,
      lagMs: c.lagMs,
      max: 100,
      marks: [
        { value: 100, label: "100%" },
        { value: 50, label: "50%" },
      ],
      startLabel: "1 minute ago",
    }),
  );
}

function cpuAlt(c: CpuCard): string {
  const clusters = (Object.entries(c.cpu.clusters) as [Cluster, number][])
    .map(([k, v]) => `${CLUSTER_WORD[k]} cores ${percent(v)}`)
    .join(", ");
  const peak = c.history.length
    ? `, peak ${percent(Math.max(...c.history.map((p) => p.value)))} in the last minute`
    : "";
  return `CPU ${percent(c.cpu.usage)}, ${LEVEL_WORD[c.level].toLowerCase()}. User ${percent(c.cpu.user)}, system ${percent(c.cpu.system)}${peak}.${(c.facts ?? []).map((x) => ` ${x.label} ${x.value}.`).join("")}${clusters ? ` ${clusters}.` : ""}`;
}
