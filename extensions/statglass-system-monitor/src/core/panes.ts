// What each dashboard pane shows for a machine: its card, the short value in the list, and the details as text. Pure, so
// every host, test and sample image uses the same logic.
import { type Earlier, type Problem, levels, mainVolume, problems, volumeLevel } from "../alerts/problems";
import { DEFAULT_LIMITS, type Limits } from "../alerts/limits";
import type { Card, Fact } from "../charts/card";
import {
  HOT,
  diskCard,
  gpuCard,
  groupTemperatures,
  memoryCard,
  networkCard,
  powerCard,
  sensorsCard,
  showsPowerParts,
} from "../charts/cards";
import { batteryLevel, MOST_BATTERIES, bluetoothCard } from "../charts/bluetooth";
import { CLUSTER_WORD, cpuCard } from "../charts/cpu";
import { detailsCard } from "../charts/details";
import { type OverviewRow, overviewCard } from "../charts/overview";
import { pingCard, pingLevel, delay, pingText } from "../charts/ping";
import { Scale } from "../charts/scale";
import { type Appearance, type Level, type Metric, chartTheme } from "../charts/theme";
import { type Bluetooth, batteryRows } from "../parsers/bluetooth";
import { type NetworkInfo, type WifiLink, signalFill, signalWord } from "../parsers/network-info";
import type { AppTraffic } from "../parsers/nettop";
import type { PowerExtras } from "../parsers/power-extras";
import { type OpenPort, type Ports, portOwners, portsText } from "../parsers/ports";
import { summaryCard } from "../charts/summary";
import { type Services, serviceCounts } from "../parsers/services";
import { type Containers, ENGINE_NAME, containerCounts } from "../parsers/containers";
import { type TailscaleNode, expiryText, pathText } from "../remote/tailscale";
import { isPhysicalInterface } from "./derive";
import { clock, duration, memorySize, percent, rate, storageSize, temperature, watts } from "./format";
import { type History, gpuUsage, hottest } from "./history";
import type { Bytes, TrafficTotals } from "./traffic";
import { type WebsiteCheck, certDays, isDown, websiteLevel, websiteName, websiteText } from "./websites";
import { INTERNET, type PingTrack, ROUTER, pingStats } from "./pings";
import { IP_SERVICE, type IpService, type PublicIp, countryName } from "./public-ip";
import { type Cluster, type Container, REASON, type Reading, type Snapshot, valueOf } from "./snapshot";
import { shortName } from "./widget-data";

export const PANES = [
  "overview",
  "cpu",
  "gpu",
  "memory",
  "disk",
  "network",
  "ping",
  "websites",
  "power",
  "bluetooth",
  "sensors",
  "ports",
  "services",
  "containers",
  "system",
] as const;
export type Pane = (typeof PANES)[number];
/** Things measured from this Mac or around it, which say nothing about a remote machine. */
export const LOCAL_PANES: ReadonlySet<Pane> = new Set<Pane>(["bluetooth", "ping", "websites"]);
export const PANE_TITLE: Record<Pane, string> = {
  overview: "Overview",
  cpu: "CPU",
  gpu: "GPU",
  memory: "Memory",
  disk: "Disk",
  network: "Network",
  ping: "Ping",
  websites: "Websites",
  power: "Power",
  bluetooth: "Bluetooth",
  sensors: "Sensors",
  ports: "Ports",
  services: "Services",
  containers: "Containers",
  system: "System",
};

/** Chart tops that follow the data. Kept between readings, so they can glide. */
export type Scales = { disk: Scale; network: Scale; watts: Scale; ping: Scale };
export const newScales = (): Scales => ({
  disk: new Scale(1e6),
  network: new Scale(1e5),
  watts: new Scale(5),
  ping: new Scale(20),
});

const peak = (...lines: ({ value: number }[] | undefined)[]) =>
  Math.max(0, ...lines.flatMap((l) => (l ?? []).map((p) => p.value)));

export function updateScales(s: Scales, h: History, now: number): void {
  s.disk.update(peak(h.read, h.write), now);
  s.network.update(peak(h.rx, h.tx), now);
  s.watts.update(
    peak(...(showsPowerParts(h.cpuWatts, h.systemWatts) ? [h.cpuWatts, h.gpuWatts] : [h.systemWatts])),
    now,
  );
}

export function updatePingScale(s: Scales, tracks: PingTrack[], now: number): void {
  const recent = tracks.filter((t) => t.id === INTERNET || t.id === ROUTER).flatMap((t) => t.points);
  s.ping.update(Math.max(0, ...recent.filter((p) => p.at > now - 65_000).map((p) => p.value ?? 0)), now);
}

/** The address this Mac has on the internet, once the user has picked a service to ask. */
export type PublicIpState = { service: IpService; ip?: PublicIp; failed?: boolean };

export type View = {
  snapshot: Snapshot;
  history: History;
  /** The background check's confirmed figures, until `history` covers enough time to judge on its own. */
  earlier?: Earlier;
  scales: Scales;
  appearance: Appearance;
  unit: "c" | "f";
  lagMs: number;
  /** Traffic per app, only while the Network pane is open. */
  apps?: AppTraffic[];
  /** Read on their own, because they change slowly. Only for this Mac. */
  bluetooth?: Reading<Bluetooth>;
  pings?: PingTrack[];
  publicIp?: PublicIpState;
  /** The network the machine is on, only while the Network pane is open. */
  lan?: Reading<NetworkInfo>;
  /** The charger and the energy each process uses, only while the Power pane is open. */
  energy?: Reading<PowerExtras>;
  /** Only while the Ports pane is open, but kept for its row afterwards. */
  ports?: Reading<Ports>;
  services?: Reading<Services>;
  /** Bytes in and out by day, as the background check counted them. Only while the Network pane is open. */
  traffic?: TrafficTotals;
  /** The websites the user watches, and their last checks, from this Mac. */
  websites?: { list: string[]; checks: Record<string, WebsiteCheck> };
  /** Docker or Podman, only while the Containers pane is open. */
  containers?: Reading<Containers>;
  /** The machine on the tailnet, as Tailscale on this Mac sees it. Only while the System pane is open. */
  tailscale?: { node: TailscaleNode; self: boolean };
  /** When a value counts as high. */
  limits?: Limits;
  /** The longest a list of apps or processes may get. */
  rows?: number;
};
/** Rows in each list, unless the user chose another number. */
export const DEFAULT_ROWS = 5;
export const NO_WEBSITES = "No websites watched yet";
const LEVEL_RANK: Record<Level, number> = { normal: 0, high: 1, critical: 2 };

/** The fastest core type this machine has, with its speed. */
function topSpeed(s: Snapshot): Fact | undefined {
  const cpu = valueOf(s.cpu);
  for (const cluster of ["super", "performance", "efficiency"] as Cluster[]) {
    const mhz = cpu?.mhz?.[cluster];
    if (mhz) return { label: `${CLUSTER_WORD[cluster]} cores`, value: clock(mhz) };
  }
  return cpu?.averageMhz ? { label: "Clock speed", value: clock(cpu.averageMhz) } : undefined;
}

function tempFact(s: Snapshot, group: "cpu" | "gpu", unit: "c" | "f"): Fact[] {
  const t = hottest(s, group);
  return t === undefined ? [] : [{ label: "Temperature", value: temperature(t, unit) }];
}

/** The card, or why there is none. */
export function paneCard(pane: Pane, v: View): Reading<Card> {
  const { snapshot: s, history: h, scales, unit, lagMs, limits = DEFAULT_LIMITS, earlier } = v;
  const level = levels(s, h, limits, earlier);
  const theme = (m: Metric) => chartTheme(v.appearance, m);
  const card = (value: Card): Reading<Card> => ({ ok: true, value });
  switch (pane) {
    case "overview":
      return card(
        overviewCard(theme("cpu"), {
          problems: problems(s, h, unit, limits, earlier),
          rows: overviewRows(v, level),
          lagMs,
        }),
      );
    case "cpu": {
      if (!s.cpu.ok) return s.cpu;
      const speed = topSpeed(s);
      const facts = [...tempFact(s, "cpu", unit), ...(speed ? [speed] : [])];
      return card(cpuCard(theme("cpu"), { cpu: s.cpu.value, history: h.cpu ?? [], lagMs, level: level.cpu, facts }));
    }
    case "gpu": {
      if (!s.gpus.ok) return s.gpus;
      const g = s.gpus.value[0];
      const facts = tempFact(s, "gpu", unit);
      if (g.fps !== undefined) facts.push({ label: "Frames a second", value: String(Math.round(g.fps)) });
      else if (g.watts !== undefined) facts.push({ label: "Power", value: watts(g.watts) });
      return card(gpuCard(theme("gpu"), { gpus: s.gpus.value, history: h.gpu ?? [], facts, level: level.gpu, lagMs }));
    }
    case "memory":
      if (!s.memory.ok) return s.memory;
      return card(
        memoryCard(theme("memory"), { memory: s.memory.value, history: h.memory ?? [], level: level.memory, lagMs }),
      );
    case "disk": {
      if (!s.volumes.ok) return s.volumes;
      const main = mainVolume(s.volumes.value, limits);
      if (!main) return { ok: false, reason: "No disks found" };
      return card(
        diskCard(theme("disk"), {
          volumes: s.volumes.value,
          main,
          levelOf: (volume) => volumeLevel(volume, limits),
          limit: limits.disk.high / 100,
          level: level.disk,
          io: valueOf(s.diskIo),
          read: h.read ?? [],
          write: h.write ?? [],
          scale: scales.disk,
          health: valueOf(s.health)?.find((d) => d.failing),
          lagMs,
        }),
      );
    }
    case "network":
      if (!s.net.ok) return s.net;
      return card(
        networkCard(theme("network"), {
          rx: s.net.value.rx,
          tx: s.net.value.tx,
          down: h.rx ?? [],
          up: h.tx ?? [],
          scale: scales.network,
          lagMs,
        }),
      );
    case "power":
      if (!s.battery.ok && !s.power.ok) return s.power;
      return card(
        powerCard(theme("power"), {
          battery: valueOf(s.battery),
          power: valueOf(s.power),
          cpu: h.cpuWatts ?? [],
          gpu: h.gpuWatts ?? [],
          system: h.systemWatts ?? [],
          scale: scales.watts,
          level: level.battery,
          lagMs,
        }),
      );
    case "ping":
      if (!v.pings?.length) return { ok: false, reason: REASON.collecting };
      // An answer can be a second old when it is drawn, so this line runs a little further behind than the others.
      return card(pingCard(theme("network"), { tracks: v.pings, scale: scales.ping, lagMs: lagMs && lagMs + 1200 }));
    case "bluetooth": {
      const b = v.bluetooth ?? { ok: false, reason: REASON.collecting };
      if (!b.ok) return b;
      if (!b.value.on) return { ok: false, reason: "Bluetooth is off" };
      const connected = b.value.devices.filter((d) => d.connected).length;
      const rows = batteryRows(b.value);
      if (!rows.length) return { ok: false, reason: connected ? "No battery levels reported" : "No device connected" };
      return card(bluetoothCard(theme("power"), { rows, connected }));
    }
    case "sensors":
      if (!s.temperatures.ok) return s.temperatures;
      if (!s.temperatures.value.length) return { ok: false, reason: "No sensors found" };
      return card(
        sensorsCard(theme("cpu"), {
          temperatures: s.temperatures.value,
          cpu: h.cpuTemp ?? [],
          gpu: h.gpuTemp ?? [],
          unit,
          level: level.temperature,
          limit: limits.temperature.high,
          lagMs,
        }),
      );
    case "ports": {
      const r = v.ports ?? { ok: false, reason: REASON.collecting };
      if (!r.ok) return r;
      const open = countPorts(reachable(r.value.list));
      const owners = new Set(r.value.list.map((p) => p.pid ?? `${p.proto} ${p.port}`)).size;
      return card(
        summaryCard(theme("network"), {
          value: String(open),
          unit: open === 1 ? "port" : "ports",
          note: open ? "Open to other machines" : "None open to other machines",
          level: "normal",
          facts: [
            { label: "Only this machine", value: String(countPorts(r.value.list) - open) },
            { label: "Programs", value: String(owners) },
          ],
        }),
      );
    }
    case "services": {
      const r = v.services ?? { ok: false, reason: REASON.collecting };
      if (!r.ok) return r;
      const n = serviceCounts(r.value);
      return card(
        summaryCard(theme("cpu"), {
          value: String(n.failed),
          unit: "failed",
          note: n.failed
            ? n.failed === 1
              ? "1 service failed"
              : "Services stopped with errors"
            : `No ${r.value.manager} service has failed`,
          level: n.failed ? "high" : "normal",
          word: "Needs a look",
          facts: [
            { label: "Running", value: String(n.running) },
            { label: "All services", value: String(r.value.list.length) },
          ],
        }),
      );
    }
    case "websites": {
      const w = v.websites;
      if (!w) return { ok: false, reason: REASON.collecting };
      if (!w.list.length) return { ok: false, reason: NO_WEBSITES };
      const now = s.receivedAt;
      const checked = w.list.flatMap((u) => (w.checks[u] ? [w.checks[u]] : []));
      if (!checked.length) return { ok: false, reason: REASON.collecting };
      const down = checked.filter(isDown);
      const soonest = checked
        .map((c) => ({ c, days: certDays(c, now) }))
        .filter((x) => x.days !== undefined)
        .sort((a, b) => a.days! - b.days!)[0];
      const worst = checked.map((c) => websiteLevel(c, now)).sort((a, b) => LEVEL_RANK[b] - LEVEL_RANK[a])[0];
      const times = checked.flatMap((c) => (c.ms === undefined ? [] : [c.ms]));
      return card(
        summaryCard(theme("network"), {
          value: String(checked.length - down.length),
          unit: `of ${w.list.length} up`,
          note: down.length
            ? down.length === 1
              ? `${shortName(websiteName(down[0].url), 34)} is down`
              : `${down.length} websites are down`
            : "Every website answers",
          level: worst,
          word: worst === "critical" ? "Down" : "Needs a look",
          facts: [
            { label: "Slowest", value: times.length ? `${Math.max(...times)} ms` : "–" },
            {
              label: "Next certificate",
              value: soonest ? (soonest.days! < 0 ? "Expired" : `${soonest.days} days`) : "–",
            },
          ],
        }),
      );
    }
    case "containers": {
      const r = v.containers ?? { ok: false, reason: REASON.collecting };
      if (!r.ok) return r;
      const n = containerCounts(r.value);
      const running = r.value.list.filter((c) => c.cpu !== undefined || c.memoryBytes !== undefined);
      const cpu = running.reduce((t, c) => t + (c.cpu ?? 0), 0);
      const memory = running.reduce((t, c) => t + (c.memoryBytes ?? 0), 0);
      return card(
        summaryCard(theme("memory"), {
          value: String(n.running),
          unit: "running",
          note: n.failed
            ? n.failed === 1
              ? "1 container failed"
              : `${n.failed} containers failed`
            : `${r.value.list.length} ${ENGINE_NAME[r.value.engine]} containers in all`,
          level: n.failed ? "high" : "normal",
          word: "Needs a look",
          facts: [
            { label: "CPU", value: running.length ? percent(cpu) : "–" },
            { label: "Memory", value: running.length ? memorySize(memory) : "–" },
          ],
        }),
      );
    }
    case "system":
      return { ok: false, reason: "" };
  }
}

/** True when the pane has nothing to show until the helper is installed on that Mac. */
export function needsHelper(pane: Pane, s: Snapshot): boolean {
  const lacks = (r: Reading<unknown>) => !r.ok && r.reason === REASON.needsHelper;
  if (pane === "sensors") return lacks(s.temperatures);
  if (pane === "gpu") return lacks(s.gpus);
  return pane === "power" && !s.battery.ok && lacks(s.power);
}

/** The list under the card, drawn on the same glass. */
export function paneList(pane: Pane, v: View): Card | undefined {
  const metric: Partial<Record<Pane, Metric>> = {
    gpu: "gpu",
    memory: "memory",
    disk: "disk",
    network: "network",
    ping: "network",
    ports: "network",
  };
  // Temperatures are read in plain ink, so that a warm part never looks like a warning.
  const theme = chartTheme(
    v.appearance,
    pane === "sensors" || pane === "bluetooth" ? "power" : (metric[pane] ?? "cpu"),
  );
  return detailsCard(theme, paneDetails(pane, v));
}

function wifiLinkText(w: WifiLink): string | undefined {
  const parts = [
    w.rateMbps && `${Math.round(w.rateMbps)} Mb/s`,
    w.generation && `Wi-Fi ${w.generation}`,
    w.ghz && `${w.ghz} GHz`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : undefined;
}

/** Each port once, however many addresses it listens on. */
const countPorts = (list: OpenPort[]) => new Set(list.map((p) => `${p.proto} ${p.port}`)).size;
const reachable = (list: OpenPort[]) => list.filter((p) => p.scope !== "local");

/** Two servers at most, so the row stays one line. */
function dnsText(list: string[]): string | undefined {
  if (!list.length) return undefined;
  const more = list.length - 2;
  return list.slice(0, 2).join(", ") + (more > 0 ? ` +${more}` : "");
}

const why = (r: Reading<unknown>) => (r.ok ? "Not reported" : r.reason);

function overviewRows(v: View, level: ReturnType<typeof levels>): OverviewRow[] {
  const { snapshot: s, history: h } = v;
  const rows: OverviewRow[] = [];
  const cpu = valueOf(s.cpu);
  rows.push({
    metric: "cpu",
    label: "CPU",
    level: level.cpu,
    value: cpu ? percent(cpu.usage) : "",
    missing: cpu ? undefined : why(s.cpu),
    history: h.cpu,
    max: 100,
  });
  const gpu = gpuUsage(s);
  // Most servers have no GPU, so a row saying so would only be in the way.
  if (gpu !== undefined)
    rows.push({ metric: "gpu", label: "GPU", level: level.gpu, value: percent(gpu), history: h.gpu, max: 100 });
  const m = valueOf(s.memory);
  rows.push({
    metric: "memory",
    label: "Memory",
    level: level.memory,
    value: m ? percent((m.used / m.total) * 100) : "",
    missing: m ? undefined : why(s.memory),
    history: h.memory,
    max: 100,
  });
  const disk = mainVolume(valueOf(s.volumes), v.limits);
  rows.push({
    metric: "disk",
    label: "Disk",
    level: level.disk,
    value: disk ? `${storageSize(disk.available)} free` : "",
    missing: disk ? undefined : why(s.volumes),
    fill: disk && disk.used / disk.total,
  });
  const net = valueOf(s.net);
  rows.push({
    metric: "network",
    label: "Network",
    level: "normal",
    value: net ? `↓ ${rate(net.rx)}` : "",
    missing: net ? undefined : why(s.net),
    history: h.rx,
    max: v.scales.network.top,
  });
  const temp = hottest(s, "cpu");
  if (temp !== undefined)
    rows.push({
      metric: "temperature",
      label: "Temperature",
      level: level.temperature,
      value: temperature(temp, v.unit),
      history: h.cpuTemp,
      max: 110,
    });
  const battery = valueOf(s.battery);
  if (battery)
    rows.push({
      metric: "power",
      label: "Battery",
      level: level.battery,
      value: percent(battery.percent),
      fill: battery.percent / 100,
    });
  return rows;
}

export type PaneValue = { value: string; level: Level };

/** The short value beside a pane's name in the list. */
export function paneValue(pane: Pane, v: View): PaneValue {
  const s = v.snapshot;
  const level = levels(s, v.history, v.limits, v.earlier);
  const say = (value: string | undefined, l: Level = "normal"): PaneValue => ({ value: value ?? "–", level: l });
  switch (pane) {
    case "overview": {
      const list: Problem[] = problems(s, v.history, v.unit, v.limits, v.earlier);
      return list.length ? say(list[0].title, list[0].level) : say("All clear");
    }
    case "cpu":
      return say(s.cpu.ok ? percent(s.cpu.value.usage) : undefined, level.cpu);
    case "gpu": {
      const g = gpuUsage(s);
      return say(g === undefined ? undefined : percent(g), level.gpu);
    }
    case "memory":
      return say(s.memory.ok ? percent((s.memory.value.used / s.memory.value.total) * 100) : undefined, level.memory);
    case "disk": {
      const d = mainVolume(valueOf(s.volumes), v.limits);
      return say(d && percent((d.used / d.total) * 100), level.disk);
    }
    case "network":
      return say(s.net.ok ? `↓ ${rate(s.net.value.rx)}` : undefined);
    case "power": {
      const w = valueOf(s.power)?.systemWatts;
      const b = valueOf(s.battery);
      return say(b ? percent(b.percent) : w === undefined ? undefined : watts(w), level.battery);
    }
    case "ping": {
      // Measured only while the row is selected, so the last figure stays beside it.
      const stats = pingStats(v.pings?.find((t) => t.id === INTERNET));
      return say(stats?.ms === undefined ? (stats ? "No answer" : undefined) : delay(stats.ms), pingLevel(stats));
    }
    case "bluetooth": {
      const b = valueOf(v.bluetooth);
      const lowest = b && batteryRows(b)[0]?.part;
      return say(lowest && percent(lowest.percent), lowest && batteryLevel(lowest));
    }
    case "sensors": {
      const list = valueOf(s.temperatures);
      return say(
        list?.length ? temperature(Math.max(...list.map((t) => t.celsius)), v.unit) : undefined,
        level.temperature,
      );
    }
    case "ports": {
      const p = valueOf(v.ports);
      return say(p && `${countPorts(reachable(p.list))} open`);
    }
    case "services": {
      const x = valueOf(v.services);
      if (!x) return say(undefined);
      const n = serviceCounts(x);
      return n.failed ? say(`${n.failed} failed`, "high") : say(`${n.running} running`);
    }
    case "websites": {
      const w = v.websites;
      if (!w?.list.length) return say(w ? "None added" : undefined);
      const checked = w.list.flatMap((u) => (w.checks[u] ? [w.checks[u]] : []));
      if (!checked.length) return say(undefined);
      const down = checked.filter(isDown).length;
      const worst = checked.some((c) => websiteLevel(c, s.receivedAt) !== "normal");
      return down ? say(`${down} down`, "critical") : say(`${checked.length} up`, worst ? "high" : undefined);
    }
    case "containers": {
      const x = valueOf(v.containers);
      if (!x) return say(undefined);
      const n = containerCounts(x);
      return n.failed ? say(`${n.failed} failed`, "high") : say(`${n.running} running`);
    }
    case "system": {
      const boot = valueOf(s.host)?.bootAt;
      return say(boot === undefined ? undefined : `Up ${duration(s.receivedAt - boot)}`);
    }
  }
}

/** "Dec 16", or "Dec 16, 2025" from another year. Days are kept as "2026-12-16". */
export function sinceText(day: string, now = Date.now()): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const sameYear = y === new Date(now).getFullYear();
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(!sameYear && { year: "numeric" }) });
}

/** A row, with a bar when `fill` (0 to 1) is given, or the heading of a new group. */
export type Detail = { title: string; text: string; fill?: number } | { heading: string };

/** The list under the card. Only facts the card does not already show. */
export function paneDetails(pane: Pane, v: View): Detail[] {
  const s = v.snapshot;
  const most = v.rows ?? DEFAULT_ROWS;
  const out: Detail[] = [];
  const add = (title: string, text: string | undefined, fill?: number) => {
    if (text) out.push({ title, text, fill });
  };
  const group = (heading: string) => out.push({ heading });
  const busiest = (key: "cpu" | "memory" | "gpu", show: (n: number) => string) => {
    const list = [...(valueOf(s.processes) ?? [])].filter((p) => (p[key] ?? 0) > 0);
    list.sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0));
    for (const p of list.slice(0, most)) add(p.name, show(p[key] ?? 0), (p[key] ?? 0) / (list[0][key] || 1));
  };
  const host = valueOf(s.host);
  const cpu = valueOf(s.cpu);
  switch (pane) {
    case "overview":
    case "system":
      group("About this machine");
      add("Machine", host?.hostname);
      add("System", host?.osName);
      add("Chip", host?.chip);
      add("Up for", host?.bootAt === undefined ? undefined : duration(s.receivedAt - host.bootAt));
      if (pane === "overview") break;
      add("Model", host?.model);
      add("Kernel", host?.kernel);
      add("Architecture", host?.arch);
      add("Cores", cpu?.cores.length ? String(cpu.cores.length) : undefined);
      add("Memory", s.memory.ok ? memorySize(s.memory.value.total) : undefined);
      if (v.tailscale) {
        const { node, self } = v.tailscale;
        group("Tailscale");
        add("Name", node.dnsName ?? node.name);
        add(
          "Address",
          node.ips.find((ip) => !ip.includes(":")),
        );
        if (!self) add("Path from this Mac", pathText(node.path));
        add("Key expires", expiryText(node.keyExpiry, s.receivedAt));
      }
      for (const d of valueOf(s.health) ?? []) {
        group("Disk health");
        add("Disk", d.model ?? d.device);
        add("Disk life left", percent(d.lifePercent));
        add("Written in total", storageSize(d.written));
        add("Powered on", `${Math.round(d.powerOnHours).toLocaleString("en-US")} hours`);
        add("Unsafe shutdowns", String(d.unsafeShutdowns));
        if (d.mediaErrors) add("Media errors", String(d.mediaErrors));
      }
      {
        const containers = valueOf(s.containers) ?? [];
        // Stopped ones first: they are the ones worth noticing.
        const up = (c: Container) => c.state === "running";
        if (containers.length) {
          group("Containers");
          add("Running", `${containers.filter(up).length} of ${containers.length}`);
        }
        for (const c of [...containers]
          .sort((a, b) => Number(up(a)) - Number(up(b)) || a.name.localeCompare(b.name))
          .slice(0, 12))
          add(c.name, c.state.charAt(0).toUpperCase() + c.state.slice(1));
      }
      break;
    case "cpu": {
      group("Using the most CPU");
      busiest("cpu", (n) => `${n.toFixed(1)}%`);
      group("More readings");
      const load = valueOf(s.load);
      add("Load average", load?.map((l) => l.toFixed(2)).join("  "));
      for (const [cluster, mhz] of Object.entries(cpu?.mhz ?? {}).slice(0, 3))
        add(`${CLUSTER_WORD[cluster as Cluster]} speed`, clock(mhz));
      const w = valueOf(s.power)?.cpuWatts;
      add("Power", w === undefined ? undefined : watts(w));
      break;
    }
    case "gpu": {
      group("Using the most GPU");
      busiest("gpu", (n) => `${n.toFixed(1)}%`);
      group("More readings");
      const g = valueOf(s.gpus)?.[0];
      add("Clock speed", g?.mhz ? clock(g.mhz) : undefined);
      add("Power", g?.watts === undefined ? undefined : watts(g.watts));
      add("Memory in use", g?.memoryUsed === undefined ? undefined : memorySize(g.memoryUsed));
      const ane = valueOf(s.power)?.aneWatts;
      add("Neural Engine", ane === undefined ? undefined : watts(ane));
      break;
    }
    case "memory":
      group("Using the most memory");
      busiest("memory", memorySize);
      break;
    case "disk": {
      const list = (valueOf(s.processes) ?? [])
        .map((p) => ({ name: p.name, total: (p.diskRead ?? 0) + (p.diskWrite ?? 0) }))
        .filter((p) => p.total >= 1000)
        .sort((a, b) => b.total - a.total);
      group("Reading and writing the most");
      for (const p of list.slice(0, most)) add(p.name, rate(p.total), p.total / list[0].total);
      const d = valueOf(s.health)?.[0];
      if (d) {
        group("Disk health");
        add("Disk life left", percent(d.lifePercent));
        add("Written in total", storageSize(d.written));
        add("Temperature", d.celsius === undefined ? undefined : temperature(d.celsius, v.unit));
      }
      break;
    }
    case "network": {
      // First, so it shows without scrolling: the apps below can fill the pane. Counted by the background check from
      // the interfaces' own counters; Tinycast never runs that check, so there it says why it is empty.
      group("Traffic");
      const t = v.traffic;
      if (t) {
        const both = (b: Bytes) => `↓ ${storageSize(b.rx)}   ↑ ${storageSize(b.tx)}`;
        add("Today", both(t.today));
        add("This month", both(t.month));
        if (t.lastMonth.rx + t.lastMonth.tx > 0) add("Last month", both(t.lastMonth));
        add("Counted since", sinceText(t.since));
      } else add("Not counted yet", "Background check counts it");
      group("Using the network");
      for (const a of (v.apps ?? []).slice(0, most)) add(a.name, `↓ ${rate(a.rx)}   ↑ ${rate(a.tx)}`);
      const lan = valueOf(v.lan);
      if (lan) {
        group("This network");
        const w = lan.wifi;
        if (w && !w.on) add("Wi-Fi", "Off");
        else if (w?.rssi !== undefined) {
          add(`Wi-Fi signal, ${signalWord(w.rssi).toLowerCase()}`, `${w.rssi} dBm`, signalFill(w.rssi));
          add(w.channel ? `Wi-Fi link, channel ${w.channel}` : "Wi-Fi link", wifiLinkText(w));
        }
        add(lan.iface ? `Local address, ${lan.iface}` : "Local address", lan.v4.slice(0, 2).join(", ") || lan.v6[0]);
        add("Router", lan.router);
        add("DNS servers", dnsText(lan.dns));
      }
      group("Connections");
      const list = [...(valueOf(s.net)?.interfaces ?? [])].filter((n) => n.rx + n.tx > 0);
      list.sort(
        (a, b) =>
          Number(isPhysicalInterface(b.iface)) - Number(isPhysicalInterface(a.iface)) || b.rx + b.tx - a.rx - a.tx,
      );
      for (const n of list.slice(0, 6)) add(n.iface, `↓ ${rate(n.rx)}   ↑ ${rate(n.tx)}`);
      const p = v.publicIp;
      if (p) {
        group(`Public address, from ${IP_SERVICE[p.service].name}`);
        add("IPv4", p.ip?.v4);
        add("IPv6", p.ip?.v6);
        add("Country", p.ip?.country && countryName(p.ip.country));
        if (!p.ip) add(p.failed ? "No answer" : "Asking", p.failed ? "Trying again in a minute" : " ");
      }
      break;
    }
    case "ping": {
      const tracks = v.pings ?? [];
      const near = [INTERNET, ROUTER];
      group("Your machines");
      for (const t of tracks) if (!near.includes(t.id)) add(t.name, pingText(t));
      group("Last two minutes");
      for (const t of tracks) {
        const stats = near.includes(t.id) ? pingStats(t) : undefined;
        if (stats?.slowest !== undefined) add(`${t.name}, slowest`, delay(stats.slowest));
      }
      add("Router", tracks.find((t) => t.id === ROUTER)?.note);
      break;
    }
    case "power": {
      const b = valueOf(s.battery);
      const p = valueOf(s.power);
      const e = valueOf(v.energy);
      if (e) {
        // The score Activity Monitor shows in its Energy tab. It has no unit.
        group("Highest energy impact");
        const users = e.users ?? [];
        // `top` cuts names at 16 letters. The process list has them whole.
        const full = new Map((valueOf(s.processes) ?? []).map((x) => [x.pid, x.name]));
        for (const u of users.slice(0, most))
          add(full.get(u.pid) ?? u.name, u.impact.toFixed(1), u.impact / users[0].impact);
        if (!users.length && e.usersMissing) add("Each process", e.usersMissing);
        const f = e.performance;
        if (f) {
          group("Performance");
          if (f.lowPower !== undefined) add("Low Power Mode", f.lowPower ? "On, slower to save energy" : "Off");
          if (f.speedLimit !== undefined && f.speedLimit < 100) add("CPU speed", `Held to ${f.speedLimit}% by heat`);
          if (f.thermalWarning !== undefined)
            add("Heat", f.thermalWarning ? `Level ${f.thermalWarning}, may slow down` : "No warning");
          if (f.performanceWarning) add("Performance", `Warning level ${f.performanceWarning}`);
          add("CPU governor", f.governor);
          add("Power profile", f.profile);
          if (f.throttled !== undefined)
            add("Slowed by heat", f.throttled ? `${f.throttled} times since it started` : "Never since it started");
        }
        const c = e.charger;
        if (c) {
          group("Charger");
          add("Name", c.name);
          add("Port", c.port);
          if (c.wireless) add("Kind", "Wireless");
          if (c.volts && c.amps) add("Offers", `${c.volts.toFixed(c.volts % 1 ? 1 : 0)} V at ${c.amps.toFixed(1)} A`);
          // The card already shows what a Mac's adapter offers.
          if (c.watts && !b?.adapterWatts) add("Power", watts(c.watts));
          add("Drawn from it now", c.drawWatts === undefined ? undefined : watts(c.drawWatts));
          if (!c.name && !c.port && !c.volts && !c.watts && c.drawWatts === undefined)
            add("Power adapter", "Connected");
        }
      }
      group("More readings");
      // The card leaves the GPU out when it charts the whole machine.
      if (p?.cpuWatts === undefined) add("GPU", p?.gpuWatts === undefined ? undefined : watts(p.gpuWatts));
      add("Memory", p?.dramWatts === undefined ? undefined : watts(p.dramWatts));
      add("Neural Engine", p?.aneWatts === undefined ? undefined : watts(p.aneWatts));
      if (b) {
        if (b.watts !== undefined && Math.abs(b.watts) >= 0.05)
          add(b.watts > 0 ? "Charging at" : "Draining at", watts(Math.abs(b.watts)));
        add("Battery health", b.healthPercent === undefined ? undefined : percent(b.healthPercent));
        add("Charge cycles", b.cycles === undefined ? undefined : String(b.cycles));
        add("Battery temperature", b.celsius === undefined ? undefined : temperature(b.celsius, v.unit));
      }
      break;
    }
    case "bluetooth": {
      const b = valueOf(v.bluetooth);
      if (!b?.on) break;
      group("More batteries");
      for (const r of batteryRows(b).slice(MOST_BATTERIES)) add(r.label, percent(r.part.percent));
      group("Connected, without a battery level");
      for (const d of b.devices) if (d.connected && !d.battery.length) add(d.name, d.kind ?? "Not reported");
      group("Not connected");
      for (const d of b.devices.filter((x) => !x.connected).slice(0, 12)) add(d.name, d.kind ?? "Paired");
      break;
    }
    case "ports": {
      const p = valueOf(v.ports);
      if (!p) break;
      const owner = (o: { name?: string }) => o.name ?? "Owner hidden";
      group("Open to other machines");
      for (const o of portOwners(p.list, ["all"]).slice(0, 12)) add(owner(o), portsText(o.ports));
      group("Open on one network only");
      for (const o of portOwners(p.list, ["address"]).slice(0, 8))
        add(`${owner(o)}, ${o.ports[0].address}`, portsText(o.ports));
      group("Only this machine");
      for (const o of portOwners(p.list, ["local"]).slice(0, 12)) add(owner(o), portsText(o.ports));
      group("About this list");
      add("Not shown", p.note);
      break;
    }
    case "services": {
      const x = valueOf(v.services);
      if (!x) break;
      group("Stopped with an error");
      for (const f of x.list.filter((f) => f.state === "failed").slice(0, 20)) add(f.name, f.detail ?? "Failed");
      group("About this list");
      // launchd tells a user only about that user's own services.
      if (x.manager === "launchd") add("Not shown", "System services");
      add("Watch only", "Manage outside Statglass");
      break;
    }
    case "websites": {
      const w = v.websites;
      if (!w?.list.length) break;
      group("Websites");
      for (const url of w.list) {
        const c = w.checks[url];
        add(websiteName(url), c ? websiteText(c, s.receivedAt) : "Checking");
      }
      group("About this list");
      add("Checked from", "This Mac, once a minute");
      break;
    }
    case "containers": {
      const x = valueOf(v.containers);
      if (!x) break;
      const n = containerCounts(x);
      const running = x.list
        .filter((c) => c.state === "running" || c.state === "restarting" || c.state === "paused")
        .sort((a, b) => (b.cpu ?? 0) - (a.cpu ?? 0));
      group("Running");
      for (const c of running.slice(0, 15)) {
        const figures = [
          c.cpu === undefined ? undefined : `${percent(c.cpu)} CPU`,
          c.memoryBytes === undefined ? undefined : memorySize(c.memoryBytes),
        ].filter(Boolean);
        add(c.name, c.state === "running" ? figures.join(", ") || "Running" : c.status, (c.cpu ?? 0) / 100);
      }
      group("Stopped with an error");
      for (const c of x.list.filter((c) => c.exitCode !== undefined || c.state === "dead").slice(0, 10))
        add(c.name, c.status);
      group("Stopped");
      const stopped = x.list.filter((c) => !running.includes(c) && c.exitCode === undefined && c.state !== "dead");
      for (const c of stopped.slice(0, 8)) add(c.name, c.status);
      if (stopped.length > 8) add("And more", `${stopped.length - 8} others`);
      group("About this list");
      add("Engine", `${ENGINE_NAME[x.engine]}, ${n.running + n.failed + n.stopped} containers`);
      break;
    }
    case "sensors": {
      const list = valueOf(s.temperatures) ?? [];
      const shown = (celsius: number) => temperature(celsius, v.unit);
      const groups = groupTemperatures(list);
      group("Hottest by part");
      for (const g of groups) add(g.name, shown(g.max.celsius), g.max.celsius / HOT);
      group("Fans");
      if (!s.fans.ok) add("Not shown", s.fans.reason);
      for (const fan of valueOf(s.fans) ?? [])
        add(fan.name, fan.rpm > 0 ? `${Math.round(fan.rpm)} RPM` : "Stopped", fan.max ? fan.rpm / fan.max : undefined);
      for (const g of groups) {
        // One sensor alone was already named above.
        const own = list.filter((x) => x.group === g.group);
        if (own.length < 2) continue;
        group(`${g.name} sensors, average ${shown(g.mean)}`);
        for (const x of own) add(x.name, shown(x.celsius));
      }
      break;
    }
  }
  // A group nothing was found for has no heading either.
  return out.filter((d, i) => !("heading" in d) || (out[i + 1] !== undefined && !("heading" in out[i + 1])));
}
