// What is wrong with a machine right now, worst first, and the likely cause. Pure.
import { duration, memorySize, percent, storageSize, temperature } from "../core/format";
import { type History, type Point, sustained } from "../core/history";
import { type Process, type Snapshot, type Volume, valueOf } from "../core/snapshot";
import { type Level, levelOf } from "../charts/theme";
import { DEFAULT_LIMITS, type Limits, MEMORY_SHARE } from "./limits";

export type Subject = "cpu" | "gpu" | "memory" | "disk" | "temperature" | "battery";
export type Problem = {
  subject: Subject;
  level: Exclude<Level, "normal">;
  /** "Disk almost full" */
  title: string;
  /** "Macintosh HD has 8.2 GB free" */
  detail: string;
};

/** Short bursts are normal, so load has to last this long before it counts. */
export const SUSTAINED_MS = 30_000;

/**
 * What the background check already confirmed, for a screen that has not yet watched for SUSTAINED_MS itself. Without
 * it, a screen opened on a Mac that has been busy for minutes would say all is well for its first half minute.
 */
export type Earlier = Partial<Record<"cpu" | "cpuTemp" | "memory", number>>;
/** A large disk at 95% can still have plenty of room, so a lot of free space lowers the level. */
const ROOMY_BYTES = 100e9;

/**
 * The load that lasted. While a screen has watched too briefly to say, the background check's figure, but never above
 * what the screen has seen so far: a load that has just ended must not linger.
 */
function lasting(points: Point[] | undefined, before: number | undefined): number | undefined {
  const own = sustained(points, SUSTAINED_MS);
  if (own !== undefined || before === undefined) return own;
  if (!points?.length) return before;
  return Math.min(before, points.reduce((t, p) => t + p.value, 0) / points.length);
}

const short = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

const top = (list: Process[] | undefined, key: (p: Process) => number) =>
  list?.length ? list.reduce((a, b) => (key(b) > key(a) ? b : a)) : undefined;

export function volumeLevel(v: Volume, limits: Limits = DEFAULT_LIMITS): Level {
  // Disk images and read-only disks are often full by design, and nothing can be done about a share from here.
  if (v.network || v.image || v.readOnly) return "normal";
  const level = levelOf((v.used / v.total) * 100, limits.disk);
  return v.available > ROOMY_BYTES && level !== "normal" ? (level === "critical" ? "high" : "normal") : level;
}

/** The volume to lead with: the fullest one in trouble, otherwise the one the system runs from. */
export function mainVolume(volumes: Volume[] | undefined, limits: Limits = DEFAULT_LIMITS): Volume | undefined {
  if (!volumes?.length) return undefined;
  const root = volumes.find((v) => v.mount === "/") ?? volumes[0];
  const rank = { normal: 0, high: 1, critical: 2 };
  return volumes.reduce((a, b) => (rank[volumeLevel(b, limits)] > rank[volumeLevel(a, limits)] ? b : a), root);
}

export function levels(
  s: Snapshot,
  h: History,
  limits: Limits = DEFAULT_LIMITS,
  earlier?: Earlier,
): Record<Subject, Level> {
  const cpu = lasting(h.cpu, earlier?.cpu);
  const memory = valueOf(s.memory);
  const heat = lasting(h.cpuTemp, earlier?.cpuTemp);
  const battery = valueOf(s.battery);
  const volume = mainVolume(valueOf(s.volumes), limits);
  const failing = valueOf(s.health)?.some((d) => d.failing || d.lifePercent <= 5);
  const memoryUse = lasting(h.memory, earlier?.memory);
  return {
    cpu: cpu === undefined ? "normal" : levelOf(cpu, limits.cpu),
    // A busy GPU is doing what it was asked to, and slows nothing else down.
    gpu: "normal",
    // macOS fills memory on purpose, so its own pressure figure decides, unless the user set a limit. Elsewhere the
    // share in use does.
    memory:
      memory?.pressure && !limits.memory
        ? ({ normal: "normal", warning: "high", critical: "critical" } as const)[memory.pressure]
        : memoryUse === undefined
          ? "normal"
          : levelOf(memoryUse, limits.memory ?? MEMORY_SHARE),
    disk: failing ? "critical" : volume ? volumeLevel(volume, limits) : "normal",
    temperature: heat === undefined ? "normal" : levelOf(heat, limits.temperature),
    battery:
      !battery || battery.onAc
        ? "normal"
        : battery.percent <= 10
          ? "critical"
          : battery.percent <= 20
            ? "high"
            : "normal",
  };
}

export function problems(
  s: Snapshot,
  h: History,
  unit: "c" | "f" = "c",
  limits: Limits = DEFAULT_LIMITS,
  earlier?: Earlier,
): Problem[] {
  const level = levels(s, h, limits, earlier);
  const out: Problem[] = [];
  const add = (subject: Subject, title: string, detail: string) => {
    const l = level[subject];
    if (l !== "normal") out.push({ subject, level: l, title, detail });
  };
  const list = valueOf(s.processes);

  const volume = mainVolume(valueOf(s.volumes), limits);
  const bad = valueOf(s.health)?.find((d) => d.failing || d.lifePercent <= 5);
  if (bad) add("disk", "Disk is failing", `${short(bad.model ?? bad.device, 18)} is failing, back up`);
  else if (volume) add("disk", "Disk almost full", `${short(volume.name, 16)}: ${storageSize(volume.available)} free`);

  const hog = top(list, (p) => p.memory);
  add(
    "memory",
    "Memory is short",
    hog ? `${short(hog.name, 20)} uses ${memorySize(hog.memory)}` : "Close something large",
  );

  const heat = lasting(h.cpuTemp, earlier?.cpuTemp);
  const busy = top(list, (p) => p.cpu);
  if (heat !== undefined) add("temperature", "Running hot", `CPU at ${temperature(heat, unit)}`);

  const load = lasting(h.cpu, earlier?.cpu);
  add(
    "cpu",
    "CPU is busy",
    // Percent of one core, as process lists show it.
    busy && busy.cpu >= 50
      ? `${short(busy.name, 20)}: ${Math.round(busy.cpu)}% CPU`
      : `${percent(load ?? 0)} for 30 seconds`,
  );

  const battery = valueOf(s.battery);
  if (battery)
    add(
      "battery",
      "Battery is low",
      battery.minutesToEmpty
        ? `${percent(battery.percent)}, ${duration(battery.minutesToEmpty * 60_000)} left`
        : `${percent(battery.percent)} left`,
    );

  return out.sort((a, b) => Number(b.level === "critical") - Number(a.level === "critical"));
}
