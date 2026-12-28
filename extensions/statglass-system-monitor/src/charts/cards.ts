// The cards for GPU, memory, disk, network, power and sensors. All follow the CPU card: the number, its last minute,
// then its parts. Pure.
import { duration, memorySize, percent, rate, scaled, storageSize, temperature, watts } from "../core/format";
import type { Point } from "../core/history";
import type { Battery, DiskHealth, Gpu, Memory, Power, Temperature, TemperatureGroup, Volume } from "../core/snapshot";
import { type Card, type Fact, INNER_W, type MeterRow, PAD, ROW_H, card, headline, legend, meterRows } from "./card";
import type { Scale } from "./scale";
import { f, text } from "./svg";
import { type ChartTheme, type Level, LEVEL_WORD, accentOf, levelColor } from "./theme";
import { type Series, type TimelineOpts, timeline } from "./timeline";

/** Shared with the CPU card. A whole card stays under about 260 px, so the list below it shows in the same pane. */
export const CHART_Y = 94;
export const CHART_H = 86;
export const PARTS_Y = 198;
const bottom = (y: number) => y + 6;

type Moving = { lagMs: number };

const PERCENT_MARKS = [
  { value: 100, label: "100%" },
  { value: 50, label: "50%" },
];

const minute = (t: ChartTheme, series: Series[], o: Pick<TimelineOpts, "lagMs" | "max" | "marks" | "settled">) =>
  timeline(t, PAD, CHART_Y, INNER_W, CHART_H, series, { id: "tl", windowMs: 60_000, startLabel: "1 minute ago", ...o });

/** A chart whose top follows the data. */
const scaledMinute = (t: ChartTheme, series: Series[], lagMs: number, scale: Scale, label: (v: number) => string) =>
  minute(t, series, {
    lagMs,
    max: (now) => scale.at(now),
    settled: (now) => scale.settled(now),
    marks: [scale.top, scale.top / 2].map((value) => ({ value, label: label(value).replace(".0 ", " ") })),
  });

const spoken = (level: Level, word?: string) =>
  level === "normal" ? "" : `, ${(word ?? LEVEL_WORD[level]).toLowerCase()}`;
const facts = (list: Fact[]) => list.map((x) => ` ${x.label} ${x.value}.`).join("");
const rowsAlt = (rows: MeterRow[]) => rows.map((r) => ` ${r.label} ${r.value}.`).join("");

// Memory

export type MemoryCard = Moving & { memory: Memory; history: Point[]; level: Level };

export function memoryCard(t: ChartTheme, c: MemoryCard): Card {
  const m = c.memory;
  const used = (m.used / m.total) * 100;
  const parts = (
    m.app !== undefined
      ? [
          { label: "Apps", bytes: m.app, opacity: 1 },
          { label: "Wired", bytes: m.wired ?? 0, opacity: 0.66 },
          { label: "Compressed", bytes: m.compressed ?? 0, opacity: 0.4 },
          { label: "Cached files", bytes: m.cached ?? 0, opacity: 0.18 },
        ]
      : [
          { label: "Used", bytes: m.used, opacity: 1 },
          { label: "Cached files", bytes: m.cached ?? 0, opacity: 0.25 },
        ]
  ).filter((p) => p.bytes > 0);
  let x = PAD;
  const gap = 2;
  const bar = parts
    .map((p) => {
      const w = Math.max(2, Math.min(PAD + INNER_W - x, (p.bytes / m.total) * INNER_W - gap));
      const out = `<rect x="${f(x)}" y="${PARTS_Y}" width="${f(w)}" height="12" fill="${t.accent}" fill-opacity="${p.opacity}"/>`;
      x += w + gap;
      return out;
    })
    .join("");
  const col = INNER_W / parts.length;
  const key = parts
    .map((p, i) => {
      const cx = PAD + i * col;
      return `<rect x="${f(cx)}" y="${PARTS_Y + 21}" width="9" height="9" rx="2.5" fill="${t.accent}" fill-opacity="${p.opacity}"/>${text(cx + 15, PARTS_Y + 29, p.label, { size: 11, fill: t.muted })}${text(cx + 15, PARTS_Y + 44, memorySize(p.bytes), { size: 12, fill: t.fg })}`;
    })
    .join("");
  const top: Fact[] = [];
  if (m.pressure)
    top.push({ label: "Pressure", value: { normal: "Normal", warning: "High", critical: "Critical" }[m.pressure] });
  if (m.swapTotal !== undefined) top.push({ label: "Swap used", value: memorySize(m.swapUsed ?? 0) });
  const note = `${memorySize(m.used)} of ${memorySize(m.total)}`;
  return card(
    t,
    PARTS_Y + 56,
    `${headline(t, { value: String(Math.round(used)), unit: "%", note, level: c.level, facts: top, fill: used / 100 })}
<defs><clipPath id="mem"><rect x="${PAD}" y="${PARTS_Y}" width="${INNER_W}" height="12" rx="5"/></clipPath></defs>
<g clip-path="url(#mem)"><rect x="${PAD}" y="${PARTS_Y}" width="${INNER_W}" height="12" fill="${t.track}"/>${bar}</g>${key}`,
    `Memory ${percent(used)}${spoken(c.level)}. ${note}.${facts(top)}${parts.map((p) => ` ${p.label} ${memorySize(p.bytes)}.`).join("")}`,
    minute(t, [{ points: c.history, color: t.accent }], { lagMs: c.lagMs, max: 100, marks: PERCENT_MARKS }),
  );
}

// GPU

export type GpuCard = Moving & { gpus: Gpu[]; history: Point[]; facts: Fact[]; level: Level };

export function gpuCard(t: ChartTheme, c: GpuCard): Card {
  const main = c.gpus.reduce((a, b) => ((b.usage ?? -1) > (a.usage ?? -1) ? b : a));
  const row = (label: string, value: number | undefined): MeterRow[] =>
    value === undefined ? [] : [{ label, value: percent(value), fill: value / 100, color: t.accent }];
  const memory = (g: Gpu, label: string): MeterRow[] =>
    g.memoryUsed !== undefined && g.memoryTotal
      ? [
          {
            label,
            value: `${memorySize(g.memoryUsed)} of ${memorySize(g.memoryTotal)}`,
            fill: g.memoryUsed / g.memoryTotal,
            color: t.accent,
          },
        ]
      : [];
  const rows =
    c.gpus.length > 1
      ? c.gpus.slice(0, 4).flatMap((g, i) => row(g.name ?? `GPU ${i + 1}`, g.usage))
      : [...row("Rendering", main.renderer), ...row("Geometry", main.tiler), ...memory(main, "Graphics memory")];
  const name = [main.name, main.cores && `${main.cores} cores`].filter(Boolean).join(", ") || "GPU";
  const usage = main.usage;
  return card(
    t,
    rows.length ? bottom(PARTS_Y + rows.length * ROW_H) : PARTS_Y - 6,
    headline(t, {
      value: usage === undefined ? "–" : String(Math.round(usage)),
      unit: usage === undefined ? "" : "%",
      note: name,
      level: c.level,
      facts: c.facts,
      fill: (usage ?? 0) / 100,
    }) + meterRows(t, PARTS_Y, rows),
    `GPU ${usage === undefined ? "load not reported" : percent(usage)}. ${name}.${facts(c.facts)}${rowsAlt(rows)}`,
    minute(t, [{ points: c.history, color: t.accent }], { lagMs: c.lagMs, max: 100, marks: PERCENT_MARKS }),
  );
}

// Disk

export type DiskCard = Moving & {
  volumes: Volume[];
  /** The one to lead with. */
  main: Volume;
  levelOf: (v: Volume) => Level;
  /** Where "High" starts, 0 to 1. */
  limit: number;
  level: Level;
  io?: { read: number; write: number };
  read: Point[];
  write: Point[];
  scale: Scale;
  health?: DiskHealth;
};

/** The second line of a pair is plain ink: two shades of one accent would be hard to tell apart. */
const pair = (t: ChartTheme, a: string, b: string) => [
  { color: t.accent, label: a },
  { color: t.muted, label: b },
];

export function diskCard(t: ChartTheme, c: DiskCard): Card {
  const used = (c.main.used / c.main.total) * 100;
  const others = [c.main, ...c.volumes.filter((v) => v !== c.main)].slice(0, 4);
  const rows = others.map((v): MeterRow => ({
    label: v.name,
    value: `${storageSize(v.available)} free of ${storageSize(v.total)}`,
    fill: v.used / v.total,
    color: levelColor(t, c.levelOf(v)),
  }));
  const top: Fact[] = c.io
    ? [
        { label: "Read", value: rate(c.io.read) },
        { label: "Write", value: rate(c.io.write) },
      ]
    : [];
  const note = `${storageSize(c.main.available)} free, ${c.main.name}`;
  const word = c.health?.failing ? "Failing" : undefined;
  const y = PARTS_Y + 14;
  return card(
    t,
    bottom(y + rows.length * ROW_H),
    headline(t, {
      value: String(Math.round(used)),
      unit: "%",
      note,
      level: c.level,
      word,
      facts: top,
      fill: used / 100,
      limit: c.limit,
    }) +
      legend(t, PAD, PARTS_Y, pair(t, "Read", "Write")) +
      meterRows(t, y, rows),
    `Disk ${percent(used)} full${spoken(c.level, word)}. ${note}.${facts(top)}${rowsAlt(rows.slice(1))}`,
    scaledMinute(
      t,
      [
        { points: c.write, color: t.muted },
        { points: c.read, color: t.accent },
      ],
      c.lagMs,
      c.scale,
      rate,
    ),
  );
}

// Network

export type NetworkCard = Moving & { rx: number; tx: number; down: Point[]; up: Point[]; scale: Scale };

export function networkCard(t: ChartTheme, c: NetworkCard): Card {
  const down = scaled(c.rx, 1000);
  const peak = Math.max(0, ...c.down.map((p) => p.value));
  const top = [
    { label: "Upload", value: rate(c.tx) },
    { label: "Peak download", value: rate(peak) },
  ];
  return card(
    t,
    PARTS_Y + 14,
    headline(t, { value: down.value, unit: `${down.unit}/s`, note: "Download", level: "normal", facts: top }) +
      legend(t, PAD, PARTS_Y, pair(t, "Download", "Upload")),
    `Network download ${rate(c.rx)}.${facts(top)}`,
    scaledMinute(
      t,
      [
        { points: c.up, color: t.muted },
        { points: c.down, color: t.accent },
      ],
      c.lagMs,
      c.scale,
      rate,
    ),
  );
}

// Power

export type PowerCard = Moving & {
  battery?: Battery;
  power?: Power;
  cpu: Point[];
  gpu: Point[];
  system: Point[];
  scale: Scale;
  level: Level;
};

/** CPU and GPU lines, unless the machine gives its total but not the CPU's share: the GPU alone would mislead. */
export const showsPowerParts = (cpu: Point[] = [], system: Point[] = []) => cpu.length > 0 || system.length === 0;

export function batteryNote(b: Battery): string {
  const left = (minutes: number) => duration(minutes * 60_000);
  if (b.charging) return b.minutesToFull ? `Charging, ${left(b.minutesToFull)} until full` : "Charging";
  if (b.onAc) return b.percent >= 99.5 ? "Full, on power adapter" : "On power adapter, not charging";
  return b.minutesToEmpty ? `${left(b.minutesToEmpty)} left` : "On battery";
}

export function powerCard(t: ChartTheme, c: PowerCard): Card {
  const b = c.battery;
  const total = c.power?.systemWatts;
  const top: Fact[] = [];
  if (b && total !== undefined) top.push({ label: "Whole machine", value: watts(total) });
  if (b?.onAc && b.adapterWatts) top.push({ label: "Adapter", value: watts(b.adapterWatts) });
  else if (b?.healthPercent !== undefined) top.push({ label: "Battery health", value: percent(b.healthPercent) });
  const word = b && b.percent <= 20 ? (c.level === "critical" ? "Very low" : "Low") : undefined;
  const note = b ? batteryNote(b) : "Whole machine";
  const parts = showsPowerParts(c.cpu, c.system);
  const dark = t.appearance;
  const series: Series[] = parts
    ? [
        { points: c.gpu, color: accentOf("gpu", dark) },
        { points: c.cpu, color: accentOf("cpu", dark) },
      ]
    : [{ points: c.system, color: t.accent }];
  const split: Fact[] = [];
  if (c.power?.cpuWatts !== undefined) split.push({ label: "CPU", value: watts(c.power.cpuWatts) });
  if (c.power?.gpuWatts !== undefined) split.push({ label: "GPU", value: watts(c.power.gpuWatts) });
  return card(
    t,
    PARTS_Y + 14,
    headline(t, {
      value: b ? String(Math.round(b.percent)) : total === undefined ? "–" : watts(total).replace(" W", ""),
      unit: b ? "%" : total === undefined ? "" : "W",
      note,
      level: c.level,
      word,
      facts: b ? top : split,
      fill: b ? b.percent / 100 : undefined,
    }) +
      legend(
        t,
        PAD,
        PARTS_Y,
        parts
          ? split.map((s) => ({
              label: `${s.label} ${s.value}`,
              color: accentOf(s.label === "CPU" ? "cpu" : "gpu", dark),
            }))
          : [{ label: "Whole machine", color: t.accent }],
      ),
    `${b ? `Battery ${percent(b.percent)}${spoken(c.level, word)}. ${note}.` : "Power."}${b ? facts(top) : total === undefined ? "" : ` Whole machine ${watts(total)}.`}${facts(split)}`,
    scaledMinute(t, series, c.lagMs, c.scale, watts),
  );
}

// Sensors

export type SensorsCard = Moving & {
  temperatures: Temperature[];
  cpu: Point[];
  gpu: Point[];
  unit: "c" | "f";
  /** Where "Hot" starts, in degrees Celsius. */
  limit: number;
  level: Level;
};

const GROUP_WORD: Record<TemperatureGroup, string> = {
  cpu: "CPU",
  gpu: "GPU",
  memory: "Memory",
  storage: "Storage",
  battery: "Battery",
  other: "Elsewhere",
};
/** Top of the temperature scale in °C: above the point where chips slow themselves down. */
export const HOT = 110;

export function groupTemperatures(
  list: Temperature[],
): { group: TemperatureGroup; name: string; max: Temperature; mean: number }[] {
  return (Object.keys(GROUP_WORD) as TemperatureGroup[]).flatMap((group) => {
    const of = list.filter((s) => s.group === group);
    if (!of.length) return [];
    return [
      {
        group,
        name: GROUP_WORD[group],
        max: of.reduce((a, b) => (b.celsius > a.celsius ? b : a)),
        mean: of.reduce((sum, s) => sum + s.celsius, 0) / of.length,
      },
    ];
  });
}

export function sensorsCard(t: ChartTheme, c: SensorsCard): Card {
  const groups = groupTemperatures(c.temperatures);
  // Chips run hottest, so the headline is the hottest sensor of all and says where it is.
  const hottest = groups.reduce((a, b) => (b.max.celsius > a.max.celsius ? b : a));
  const shown = (celsius: number) => temperature(celsius, c.unit);
  const [value, unit] = shown(hottest.max.celsius).split(" ");
  const dark = t.appearance;
  const series = [
    { points: c.gpu, color: accentOf("gpu", dark), label: "GPU" },
    { points: c.cpu, color: accentOf("cpu", dark), label: "CPU" },
  ].filter((s) => s.points.length > 1);
  const note = `Hottest: ${hottest.max.name}`;
  const marks = [100, 50].map((v) => ({ value: v, label: shown(v).replace(" ", "") }));
  return card(
    t,
    series.length ? PARTS_Y + 14 : PARTS_Y - 6,
    headline(t, {
      value,
      unit,
      note,
      level: c.level,
      word: c.level === "normal" ? undefined : "Hot",
      fill: hottest.max.celsius / HOT,
      limit: c.limit / HOT,
    }) + legend(t, PAD, PARTS_Y, [...series].reverse()),
    `Temperature ${shown(hottest.max.celsius)}${spoken(c.level, "hot")}. ${note}.`,
    minute(t, series, { lagMs: c.lagMs, max: HOT, marks }),
  );
}
