// Reads one JSON line from the Swift helper (swift/StatglassHelper/Sources/StatglassHelper/Frame.swift). Pure.
import {
  type Battery,
  type Cluster,
  type CpuTicks,
  type DiskHealth,
  type Fan,
  type Gpu,
  type HostInfo,
  type Power,
  type Process,
  type Sample,
  type Temperature,
  type TemperatureGroup,
  type Volume,
  REASON,
  emptySample,
  missing,
  ok,
} from "../core/snapshot";

/** Readings the helper does not send every time. The last ones are used until new ones come. */
export type HelperFacts = {
  host?: HostInfo;
  volumes?: Volume[];
  health?: DiskHealth[];
  temperatures?: Temperature[];
  fans?: Fan[];
  processes?: Process[];
};

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const list = (v: unknown): Raw[] | undefined => (Array.isArray(v) ? v.filter(isRaw) : undefined);

/** Leaves out keys without a value, so `"mhz" in gpu` and `gpu.mhz !== undefined` agree. */
function some<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const CLUSTERS = new Set(["super", "performance", "efficiency"]);
const cluster = (v: unknown) => (CLUSTERS.has(v as string) ? (v as Cluster) : undefined);
const GROUPS = new Set(["cpu", "gpu", "memory", "storage", "battery"]);

function host(r: Raw): HostInfo {
  return some({
    os: "macos" as const,
    osName: `macOS ${str(r.version) ?? ""}`.trim(),
    hostname: str(r.hostname)?.replace(/\.local$/, ""),
    chip: str(r.chip),
    model: str(r.model),
    kernel: str(r.kernel),
    arch: str(r.arch),
    bootAt: num(r.bootAt),
  });
}

function volume(r: Raw): Volume[] {
  const mount = str(r.mount);
  const total = num(r.total);
  const available = num(r.available);
  if (!mount || !total || available === undefined) return [];
  return [
    some({
      mount,
      name: str(r.name) ?? mount,
      fs: str(r.format),
      device: str(r.device),
      total,
      used: Math.max(0, total - available),
      available,
      network: r.network === true ? true : undefined,
      image: r.image === true ? true : undefined,
      readOnly: r.readOnly === true ? true : undefined,
    }),
  ];
}

function health(r: Raw): DiskHealth[] {
  const device = str(r.device);
  const lifePercent = num(r.lifePercent);
  if (!device || lifePercent === undefined) return [];
  return [
    some({
      device,
      model: str(r.model),
      celsius: num(r.celsius),
      lifePercent,
      read: num(r.read) ?? 0,
      written: num(r.written) ?? 0,
      powerCycles: num(r.powerCycles) ?? 0,
      powerOnHours: num(r.powerOnHours) ?? 0,
      unsafeShutdowns: num(r.unsafeShutdowns) ?? 0,
      mediaErrors: num(r.mediaErrors) ?? 0,
      failing: (num(r.warning) ?? 0) !== 0,
    }),
  ];
}

function process(r: Raw): Process[] {
  const pid = num(r.pid);
  const name = str(r.name);
  if (pid === undefined || !name) return [];
  return [
    some({
      pid,
      ppid: num(r.ppid),
      name,
      user: str(r.user),
      cpu: num(r.cpu) ?? 0,
      memory: num(r.memory) ?? 0,
      gpu: num(r.gpu),
      diskRead: num(r.diskRead),
      diskWrite: num(r.diskWrite),
      path: str(r.path),
    }),
  ];
}

function battery(r: Raw): Battery | undefined {
  const percent = num(r.percent);
  if (percent === undefined) return undefined;
  return some({
    percent,
    charging: r.charging === true,
    onAc: r.onAc === true,
    minutesToEmpty: num(r.minutesToEmpty),
    minutesToFull: num(r.minutesToFull),
    cycles: num(r.cycles),
    healthPercent: num(r.healthPercent),
    celsius: num(r.celsius),
    watts: num(r.watts),
    adapterWatts: num(r.adapterWatts),
  });
}

const PRESSURE = { 1: "normal", 2: "warning", 4: "critical" } as const;

/** Returns nothing for a line that is not a helper frame, such as the "done" the stream ends with. */
export function parseHelper(line: string, prev: HelperFacts = {}): { sample: Sample; facts: HelperFacts } | undefined {
  if (!line.startsWith("{")) return undefined;
  let r: unknown;
  try {
    r = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (!isRaw(r)) return undefined;
  const at = num(r.time);
  if (at === undefined) return undefined;
  const s = emptySample(at, REASON.unreadable);

  const facts: HelperFacts = some({
    host: isRaw(r.host) ? host(r.host) : prev.host,
    volumes: list(r.volumes)?.flatMap(volume) ?? prev.volumes,
    health: list(r.health)?.flatMap(health) ?? prev.health,
    temperatures:
      list(r.temperatures)?.flatMap((t): Temperature[] => {
        const celsius = num(t.celsius);
        const group = (GROUPS.has(t.group as string) ? t.group : "other") as TemperatureGroup;
        return celsius === undefined ? [] : [{ name: str(t.name) ?? "Sensor", group, celsius }];
      }) ?? prev.temperatures,
    fans:
      list(r.fans)?.flatMap((f): Fan[] => {
        const rpm = num(f.rpm);
        return rpm === undefined ? [] : [some({ name: str(f.name) ?? "Fan", rpm, min: num(f.min), max: num(f.max) })];
      }) ?? prev.fans,
    processes: list(r.processes)?.flatMap(process) ?? prev.processes,
  });

  const cores = list(r.cores)?.flatMap((c): CpuTicks[] => {
    const [user, system, idle] = [num(c.user), num(c.system), num(c.idle)];
    if (user === undefined || system === undefined || idle === undefined) return [];
    return [some({ user, system, idle, cluster: cluster(c.cluster) })];
  });
  if (cores?.length) {
    const mhz = Object.entries(isRaw(r.mhz) ? r.mhz : {}).filter(([k, v]) => cluster(k) && num(v) !== undefined);
    s.cpu = ok({ cores, ...(mhz.length && { mhz: Object.fromEntries(mhz) as Partial<Record<Cluster, number>> }) });
  }
  if (Array.isArray(r.load) && r.load.length === 3 && r.load.every((v) => num(v) !== undefined))
    s.load = ok(r.load as [number, number, number]);

  if (isRaw(r.memory)) {
    const m = r.memory;
    const total = num(m.total);
    const [app, wired, compressed] = [num(m.app), num(m.wired), num(m.compressed)];
    if (total && app !== undefined && wired !== undefined && compressed !== undefined) {
      const used = Math.min(total, app + wired + compressed);
      s.memory = ok(
        some({
          total,
          used,
          available: total - used,
          app,
          wired,
          compressed,
          cached: num(m.cached),
          pressure: PRESSURE[num(m.pressure) as 1 | 2 | 4],
          swapUsed: num(m.swapUsed),
          swapTotal: num(m.swapTotal),
        }),
      );
    }
  }

  const disks = list(r.disks)?.flatMap((d) => {
    const [device, read, write] = [str(d.device), num(d.read), num(d.write)];
    if (!device || read === undefined || write === undefined) return [];
    return [{ device, read, write, ...(d.virtual === true && { virtual: true }) }];
  });
  if (disks?.length) s.diskIo = ok(disks);
  const net = list(r.network)?.flatMap((n) => {
    const [iface, rx, tx] = [str(n.name), num(n.rx), num(n.tx)];
    return iface && rx !== undefined && tx !== undefined ? [{ iface, rx, tx }] : [];
  });
  if (net?.length) s.net = ok(net);

  const w = isRaw(r.watts) ? r.watts : {};
  const power: Power = some({
    systemWatts: num(w.system),
    cpuWatts: num(w.cpu),
    gpuWatts: num(w.gpu),
    aneWatts: num(w.ane),
    dramWatts: num(w.dram),
  });
  if (Object.keys(power).length) s.power = ok(power);

  const gpus = (list(r.gpus) ?? []).map((g, i): Gpu =>
    some({
      name: str(g.name),
      usage: num(g.usage),
      renderer: num(g.renderer),
      tiler: num(g.tiler),
      memoryUsed: num(g.memoryUsed),
      mhz: num(g.mhz),
      cores: num(g.cores),
      fps: num(g.fps),
      watts: i === 0 ? power.gpuWatts : undefined,
    }),
  );
  s.gpus = gpus.length ? ok(gpus) : missing(REASON.noGpu);

  const b = isRaw(r.battery) ? battery(r.battery) : undefined;
  s.battery = b ? ok(b) : missing(REASON.noBattery);

  if (facts.host) s.host = ok(facts.host);
  if (facts.volumes) s.volumes = ok(facts.volumes);
  if (facts.health) s.health = facts.health.length ? ok(facts.health) : missing(REASON.notReported);
  if (facts.temperatures?.length) s.temperatures = ok(facts.temperatures);
  if (facts.fans) s.fans = facts.fans.length ? ok(facts.fans) : missing(REASON.noFans);
  if (facts.processes) s.processes = ok(facts.processes);
  s.containers = missing(REASON.notReported);
  return { sample: s, facts };
}
