// Pure parser for frames emitted by macosScript. No Node or Raycast imports.
import type { Frame } from "../core/frames";
import {
  type Battery,
  type DiskCounter,
  type Gpu,
  type HostInfo,
  type Memory,
  type NetCounter,
  type Power,
  type Pressure,
  type Process,
  type Reading,
  type Sample,
  type Volume,
  REASON,
  emptySample,
  missing,
  ok,
} from "../core/snapshot";

export type CoreCluster = {
  name: string;
  cores: number;
};

export type MacosFacts = {
  host?: HostInfo;
  memTotal?: number;
  cpuCount?: number;
  clusters?: CoreCluster[];
  gpuNames?: string[];
};

function num(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function parseClock(body: string | undefined): number {
  if (!body) return 0;
  const n = num(body.trim().split(/\s+/)[0]);
  return n !== undefined && n >= 0 ? n : 0;
}

function parseOs(
  body: string | undefined,
  prev: MacosFacts,
): { host: Reading<HostInfo>; memTotal?: number; cpuCount?: number; clusters?: CoreCluster[] } {
  if (body === undefined) {
    return {
      host: prev.host ? ok(prev.host) : missing(REASON.collecting),
      memTotal: prev.memTotal,
      cpuCount: prev.cpuCount,
      clusters: prev.clusters,
    };
  }
  const lines = body
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return {
      host: prev.host ? ok(prev.host) : missing(REASON.unreadable),
      memTotal: prev.memTotal,
      cpuCount: prev.cpuCount,
      clusters: prev.clusters,
    };
  }

  let productName: string | undefined;
  let productVersion: string | undefined;
  let hostname: string | undefined;
  let chip: string | undefined;
  let model: string | undefined;
  let kernel: string | undefined;
  let arch: string | undefined;
  let bootAt: number | undefined;
  let memTotal = prev.memTotal;
  let cpuCount = prev.cpuCount;
  const perfNames = new Map<number, string>();
  const perfCounts = new Map<number, number>();

  for (const line of lines) {
    let m: RegExpExecArray | null;
    if ((m = /^ProductName:\s*(.+)$/.exec(line))) {
      productName = m[1].trim();
    } else if ((m = /^ProductVersion:\s*(.+)$/.exec(line))) {
      productVersion = m[1].trim();
    } else if ((m = /^kern\.boottime:\s*\{\s*sec\s*=\s*(\d+),\s*usec\s*=\s*(\d+)\s*\}/.exec(line))) {
      const sec = Number(m[1]);
      const usec = Number(m[2]);
      if (Number.isFinite(sec) && Number.isFinite(usec)) {
        bootAt = sec * 1000 + Math.round(usec / 1000);
      }
    } else if ((m = /^machdep\.cpu\.brand_string:\s*(.+)$/.exec(line))) {
      chip = m[1].trim();
    } else if ((m = /^hw\.model:\s*(.+)$/.exec(line))) {
      model = m[1].trim();
    } else if ((m = /^hw\.memsize:\s*(\d+)$/.exec(line))) {
      memTotal = num(m[1]) ?? memTotal;
    } else if ((m = /^hw\.ncpu:\s*(\d+)$/.exec(line))) {
      cpuCount = num(m[1]) ?? cpuCount;
    } else if ((m = /^hw\.perflevel(\d+)\.name:\s*(.+)$/.exec(line))) {
      perfNames.set(Number(m[1]), m[2].trim());
    } else if ((m = /^hw\.perflevel(\d+)\.logicalcpu:\s*(\d+)$/.exec(line))) {
      const count = num(m[2]);
      if (count !== undefined) perfCounts.set(Number(m[1]), count);
    } else if ((m = /^(\d+\.\d+(?:\.\d+)?)\s+([a-zA-Z0-9_]+)$/.exec(line))) {
      kernel = m[1];
      arch = m[2];
    } else if ((m = /^hostname:\s*(.+)$/.exec(line))) {
      hostname = m[1].trim();
    } else if (!line.includes(":") && !/\s/.test(line)) {
      hostname = line;
    }
  }

  const osName = [productName, productVersion].filter(Boolean).join(" ");
  if (!osName) {
    return {
      host: prev.host ? ok(prev.host) : missing(REASON.unreadable),
      memTotal,
      cpuCount,
      clusters: prev.clusters,
    };
  }

  const clusters: CoreCluster[] = [];
  for (const idx of [...perfNames.keys()].sort((a, b) => a - b)) {
    const name = perfNames.get(idx);
    const cores = perfCounts.get(idx);
    if (name && cores !== undefined) clusters.push({ name, cores });
  }

  const host: HostInfo = {
    os: "macos",
    osName,
    ...(hostname ? { hostname } : {}),
    ...(chip ? { chip } : {}),
    ...(model ? { model } : {}),
    ...(kernel ? { kernel } : {}),
    ...(arch ? { arch } : {}),
    ...(bootAt !== undefined ? { bootAt } : {}),
  };

  return {
    host: ok(host),
    memTotal,
    cpuCount,
    clusters: clusters.length > 0 ? clusters : prev.clusters,
  };
}

function parseCpu(body: string | undefined): Sample["cpu"] {
  if (body === undefined) return missing(REASON.notReported);
  const lines = body
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\b/.exec(lines[i]);
    if (!m) continue;
    const user = num(m[1]);
    const system = num(m[2]);
    if (user !== undefined && system !== undefined && user >= 0 && system >= 0) {
      return ok({ cores: [], percent: { user, system } });
    }
  }
  return missing(REASON.unreadable);
}

function parseLoad(body: string | undefined): Sample["load"] {
  if (body === undefined) return missing(REASON.notReported);
  const matches = body.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length < 3) return missing(REASON.unreadable);
  const l1 = num(matches[0]);
  const l5 = num(matches[1]);
  const l15 = num(matches[2]);
  if (l1 === undefined || l5 === undefined || l15 === undefined) return missing(REASON.unreadable);
  return ok([l1, l5, l15]);
}

function parseSwapBytes(rawValue: string, unit: string): number | undefined {
  const val = num(rawValue);
  if (val === undefined || val < 0) return undefined;
  const mult: Record<string, number> = {
    "": 1,
    B: 1,
    K: 1024,
    M: 1024 ** 2,
    G: 1024 ** 3,
    T: 1024 ** 4,
  };
  const m = mult[unit.toUpperCase()];
  return m === undefined ? undefined : Math.round(val * m);
}

function parseMemory(body: string | undefined, fallbackTotal?: number): { memory: Reading<Memory>; memTotal?: number } {
  if (body === undefined) return { memory: missing(REASON.notReported), memTotal: fallbackTotal };

  const pageSizeMatch = /page size of (\d+) bytes/i.exec(body);
  const pageSize = num(pageSizeMatch?.[1]);

  let total = fallbackTotal;
  let pressure: Pressure | undefined;
  let swapTotal: number | undefined;
  let swapUsed: number | undefined;
  let anonymous: number | undefined;
  let purgeable: number | undefined;
  let wired: number | undefined;
  let compressed: number | undefined;
  let fileBacked: number | undefined;

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    let m: RegExpExecArray | null;
    if ((m = /^Anonymous pages:\s*(\d+)/i.exec(line))) {
      anonymous = num(m[1]);
    } else if ((m = /^Pages purgeable:\s*(\d+)/i.exec(line))) {
      purgeable = num(m[1]);
    } else if ((m = /^Pages wired down:\s*(\d+)/i.exec(line))) {
      wired = num(m[1]);
    } else if ((m = /^Pages occupied by compressor:\s*(\d+)/i.exec(line))) {
      compressed = num(m[1]);
    } else if ((m = /^File-backed pages:\s*(\d+)/i.exec(line))) {
      fileBacked = num(m[1]);
    } else if ((m = /^hw\.memsize:\s*(\d+)/.exec(line))) {
      total = num(m[1]) ?? total;
    } else if ((m = /^kern\.memorystatus_vm_pressure_level:\s*(\d+)/.exec(line))) {
      const level = num(m[1]);
      if (level === 1) pressure = "normal";
      else if (level === 2) pressure = "warning";
      else if (level === 4) pressure = "critical";
    } else if (line.startsWith("vm.swapusage:")) {
      const tm = /total\s*=\s*(\d+(?:\.\d+)?)([KMGTB]?)/i.exec(line);
      const um = /used\s*=\s*(\d+(?:\.\d+)?)([KMGTB]?)/i.exec(line);
      if (tm) swapTotal = parseSwapBytes(tm[1], tm[2]);
      if (um) swapUsed = parseSwapBytes(um[1], um[2]);
    }
  }

  if (
    pageSize === undefined ||
    pageSize <= 0 ||
    total === undefined ||
    total <= 0 ||
    anonymous === undefined ||
    purgeable === undefined ||
    wired === undefined ||
    compressed === undefined ||
    fileBacked === undefined
  ) {
    return { memory: missing(REASON.unreadable), memTotal: total };
  }

  const app = Math.max(0, anonymous - purgeable) * pageSize;
  const wiredBytes = wired * pageSize;
  const compressedBytes = compressed * pageSize;
  const used = app + wiredBytes + compressedBytes;
  const cached = (fileBacked + purgeable) * pageSize;
  const available = Math.max(0, total - used);

  return {
    memory: ok({
      total,
      used,
      available,
      app,
      wired: wiredBytes,
      compressed: compressedBytes,
      cached,
      ...(pressure ? { pressure } : {}),
      ...(swapUsed !== undefined ? { swapUsed } : {}),
      ...(swapTotal !== undefined ? { swapTotal } : {}),
    }),
    memTotal: total,
  };
}

type DfRow = { fs: string; blocks: number; avail: number; mount: string };

function shouldIgnoreMount(fs: string, mount: string): boolean {
  if (fs === "devfs" || mount === "/dev") return true;
  if (fs.startsWith("map ")) return true;
  if (mount.startsWith("/System/Volumes/")) return true;
  if (mount.startsWith("/private/var/")) return true;
  if (mount === "/Volumes/Recovery") return true;
  if (mount.includes("/CoreSimulator/") || mount.includes("/CoreDevice/")) return true;
  if (mount.toLowerCase().includes("cryptex")) return true;
  return false;
}

/** Mount points from `mount` lines such as "/dev/disk5s1 on /Volumes/App (hfs, local, read-only)". */
function readOnlyMounts(body: string | undefined): Set<string> {
  const mounts = new Set<string>();
  for (const line of body?.split("\n") ?? []) {
    const m = /^.+? on (\/.*) \(([^)]*)\)$/.exec(line.trim());
    if (m && m[2].split(", ").includes("read-only")) mounts.add(m[1]);
  }
  return mounts;
}

function parseVolumes(body: string | undefined, readOnlyBody?: string): Reading<Volume[]> {
  const readOnly = readOnlyMounts(readOnlyBody);
  if (body === undefined) return missing(REASON.notReported);
  const rows: DfRow[] = [];

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("Filesystem")) continue;
    const m = /^(.+?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(?:\d+%|-)\s+(\/.*)$/.exec(line);
    if (!m) continue;
    const blocks = num(m[2]);
    const avail = num(m[4]);
    if (blocks === undefined || avail === undefined) continue;
    rows.push({ fs: m[1].trim(), blocks, avail, mount: m[5].trim() });
  }

  if (rows.length === 0) return missing(REASON.unreadable);

  const rootRow = rows.find((r) => r.mount === "/");
  const dataRow = rows.find((r) => r.mount === "/System/Volumes/Data");
  const boot = dataRow ?? rootRow;

  const volumes: Volume[] = [];
  if (boot && boot.blocks > 0) {
    const total = boot.blocks * 1024;
    const available = boot.avail * 1024;
    volumes.push({
      mount: "/",
      name: "Macintosh HD",
      device: boot.fs,
      total,
      used: Math.max(0, total - available),
      available,
    });
  }

  for (const r of rows) {
    if (r.mount === "/" || shouldIgnoreMount(r.fs, r.mount)) continue;
    if (r.blocks <= 0) continue;
    const total = r.blocks * 1024;
    const available = r.avail * 1024;
    const name = r.mount.startsWith("/Volumes/")
      ? r.mount.slice("/Volumes/".length)
      : r.mount.split("/").pop() || r.mount;
    volumes.push({
      mount: r.mount,
      name,
      device: r.fs,
      total,
      used: Math.max(0, total - available),
      available,
      ...(readOnly.has(r.mount) && { readOnly: true }),
    });
  }

  return volumes.length > 0 ? ok(volumes) : missing(REASON.unreadable);
}

function parseDisk(body: string | undefined): Reading<DiskCounter[]> {
  if (body === undefined) return missing(REASON.notReported);
  if (!body.trim()) return missing(REASON.notReported);

  const blocks = body.split(/(?=^\+-o IOBlockStorageDriver\b)/m).filter((b) => b.includes("IOBlockStorageDriver"));
  if (blocks.length === 0) return missing(REASON.unreadable);

  const disks: DiskCounter[] = [];
  blocks.forEach((block, index) => {
    const readMatch = /"Bytes \(Read\)"=(\d+)/.exec(block);
    const writeMatch = /"Bytes \(Write\)"=(\d+)/.exec(block);
    const read = num(readMatch?.[1]);
    const write = num(writeMatch?.[1]);
    if (read === undefined || write === undefined) return;

    // An empty card reader slot: a driver with no disk in it.
    if (!/"BSD Name"/.test(block) && read === 0 && write === 0) return;

    const bsdMatch = /"BSD Name"\s*=\s*"([^"]+)"/.exec(block);
    const idMatch = /\bid\s+(0x[0-9a-fA-F]+)/.exec(block);
    const device = bsdMatch?.[1] ?? idMatch?.[1] ?? `disk#${index}`;
    const virtual = /\+-o Apple disk image media\b/i.test(block);
    disks.push({ device, read, write, ...(virtual && { virtual }) });
  });

  return disks.length > 0 ? ok(disks) : missing(REASON.unreadable);
}

function parseNet(body: string | undefined): Reading<NetCounter[]> {
  if (body === undefined) return missing(REASON.notReported);
  if (!body.trim()) return missing(REASON.notReported);

  const seen = new Set<string>();
  const counters: NetCounter[] = [];

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || !line.includes("<Link#")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 10 || !/^<Link#\d+>$/.test(parts[2])) continue;

    const rawName = parts[0];
    const iface = rawName.endsWith("*") ? rawName.slice(0, -1) : rawName;
    if (!iface || seen.has(iface)) continue;

    const rxStr = parts[parts.length - 5];
    const txStr = parts[parts.length - 2];
    if (!/^\d+$/.test(rxStr) || !/^\d+$/.test(txStr)) continue;

    const rx = num(rxStr);
    const tx = num(txStr);
    if (rx === undefined || tx === undefined) continue;

    seen.add(iface);
    counters.push({ iface, rx, tx });
  }

  return counters.length > 0 ? ok(counters) : missing(REASON.unreadable);
}

function parseGpu(body: string | undefined, prevNames?: string[]): { gpus: Reading<Gpu[]>; gpuNames?: string[] } {
  if (body === undefined) return { gpus: missing(REASON.notReported), gpuNames: prevNames };
  if (!body.trim()) return { gpus: missing(REASON.noGpu), gpuNames: prevNames };

  const blocks = body.split(/(?=^\+-o )/m).filter((b) => b.trim().startsWith("+-o "));
  if (blocks.length === 0) return { gpus: missing(REASON.noGpu), gpuNames: prevNames };

  const gpus: Gpu[] = [];
  const names: string[] = [];

  blocks.forEach((block, idx) => {
    const modelMatch = /^\s*"model"\s*=\s*"([^"]+)"/m.exec(block);
    const name = modelMatch?.[1] ?? prevNames?.[idx];
    if (name) names[idx] = name;

    const perfMatch = /^\s*"PerformanceStatistics"\s*=\s*\{([^}]*)\}/m.exec(block);
    const perf = perfMatch?.[1] ?? "";

    const usage = num(/"Device Utilization %"=(\d+(?:\.\d+)?)/.exec(perf)?.[1]);
    const renderer = num(/"Renderer Utilization %"=(\d+(?:\.\d+)?)/.exec(perf)?.[1]);
    const tiler = num(/"Tiler Utilization %"=(\d+(?:\.\d+)?)/.exec(perf)?.[1]);
    const memoryUsed = num(/"In use system memory"=(\d+)/.exec(perf)?.[1]);

    if (
      name === undefined &&
      usage === undefined &&
      renderer === undefined &&
      tiler === undefined &&
      memoryUsed === undefined
    ) {
      return;
    }

    gpus.push({
      ...(name ? { name } : {}),
      ...(usage !== undefined ? { usage } : {}),
      ...(renderer !== undefined ? { renderer } : {}),
      ...(tiler !== undefined ? { tiler } : {}),
      ...(memoryUsed !== undefined ? { memoryUsed } : {}),
    });
  });

  if (gpus.length === 0) return { gpus: missing(REASON.unreadable), gpuNames: prevNames };
  return { gpus: ok(gpus), gpuNames: names.length > 0 ? names : prevNames };
}

function parseSignedI64(raw: string | undefined): number | undefined {
  if (!raw || !/^-?\d+$/.test(raw)) return undefined;
  const v = BigInt(raw);
  // ioreg prints negative 64-bit signed integers as unsigned two's complement decimal (> 2^53).
  const signed = v >= 0x8000000000000000n ? v - 0x10000000000000000n : v;
  return Number(signed);
}

function topProp(body: string, key: string): string | undefined {
  const re = new RegExp(`^\\s*"${key}"\\s*=\\s*(.+)$`, "m");
  return re.exec(body)?.[1]?.trim();
}

function dictNum(dictLine: string | undefined, key: string): number | undefined {
  if (!dictLine) return undefined;
  const re = new RegExp(`"${key}"\\s*=\\s*(-?\\d+)`);
  return num(re.exec(dictLine)?.[1]);
}

function parseBatteryAndPower(body: string | undefined): { battery: Reading<Battery>; power: Reading<Power> } {
  if (body === undefined) {
    return { battery: missing(REASON.notReported), power: missing(REASON.needsHelper) };
  }
  if (!body.trim() || topProp(body, "BatteryInstalled") === "No") {
    return { battery: missing(REASON.noBattery), power: missing(REASON.needsHelper) };
  }

  const batteryData = topProp(body, "BatteryData");
  const powerTelemetry = topProp(body, "PowerTelemetryData");
  const adapterDetails = topProp(body, "AdapterDetails");

  const systemLoad = dictNum(powerTelemetry, "SystemLoad");
  const power: Reading<Power> =
    systemLoad !== undefined && systemLoad > 0 ? ok({ systemWatts: systemLoad / 1000 }) : missing(REASON.needsHelper);

  const currentCap = num(topProp(body, "CurrentCapacity")) ?? dictNum(batteryData, "CurrentCapacity");
  const maxCap = num(topProp(body, "MaxCapacity")) ?? dictNum(batteryData, "MaxCapacity");
  if (currentCap === undefined || maxCap === undefined || maxCap <= 0) {
    return { battery: missing(REASON.unreadable), power };
  }

  const percent = Math.min(100, Math.max(0, (currentCap / maxCap) * 100));
  const charging = topProp(body, "IsCharging") === "Yes";
  const extRaw = topProp(body, "ExternalConnected") ?? topProp(body, "AppleRawExternalConnected");
  const onAc = extRaw === "Yes";

  const avgToEmpty = num(topProp(body, "AvgTimeToEmpty")) ?? dictNum(batteryData, "AvgTimeToEmpty");
  const timeRemaining = num(topProp(body, "TimeRemaining"));
  const emptyMins = avgToEmpty !== undefined && avgToEmpty < 65535 ? avgToEmpty : timeRemaining;
  const minutesToEmpty =
    !charging && emptyMins !== undefined && emptyMins >= 0 && emptyMins < 65535 ? emptyMins : undefined;

  const avgToFull = num(topProp(body, "AvgTimeToFull"));
  const minutesToFull =
    charging && avgToFull !== undefined && avgToFull >= 0 && avgToFull < 65535 ? avgToFull : undefined;

  const cyclesRaw = num(topProp(body, "CycleCount"));
  const cycles = cyclesRaw !== undefined && cyclesRaw >= 0 ? cyclesRaw : undefined;

  const fullCap =
    num(topProp(body, "AppleRawMaxCapacity")) ??
    dictNum(batteryData, "AppleRawMaxCapacity") ??
    num(topProp(body, "NominalChargeCapacity")) ??
    dictNum(batteryData, "NominalChargeCapacity");
  const designCap = num(topProp(body, "DesignCapacity")) ?? dictNum(batteryData, "DesignCapacity");
  const healthPercent =
    fullCap !== undefined && designCap !== undefined && fullCap >= 0 && designCap > 0
      ? Math.min(100, (fullCap / designCap) * 100)
      : undefined;

  const tempRaw = num(topProp(body, "Temperature")) ?? dictNum(batteryData, "Temperature");
  const celsius = tempRaw !== undefined ? tempRaw / 100 : undefined;

  const voltage = num(topProp(body, "Voltage"));
  const amperage = parseSignedI64(topProp(body, "Amperage") ?? topProp(body, "InstantAmperage"));
  const watts = voltage !== undefined && amperage !== undefined ? (voltage * amperage) / 1_000_000 : undefined;

  const adapterWattsRaw = onAc ? dictNum(adapterDetails, "Watts") : undefined;
  const adapterWatts = adapterWattsRaw !== undefined && adapterWattsRaw > 0 ? adapterWattsRaw : undefined;

  return {
    battery: ok({
      percent,
      charging,
      onAc,
      ...(minutesToEmpty !== undefined ? { minutesToEmpty } : {}),
      ...(minutesToFull !== undefined ? { minutesToFull } : {}),
      ...(cycles !== undefined ? { cycles } : {}),
      ...(healthPercent !== undefined ? { healthPercent } : {}),
      ...(celsius !== undefined ? { celsius } : {}),
      ...(watts !== undefined ? { watts } : {}),
      ...(adapterWatts !== undefined ? { adapterWatts } : {}),
    }),
    power,
  };
}

function parseProcesses(body: string | undefined): Reading<Process[]> {
  if (body === undefined) return missing(REASON.notReported);
  const procs: Process[] = [];

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("PID")) continue;
    const m = /^(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(line);
    if (!m) continue;
    const pid = num(m[1]);
    const ppid = num(m[2]);
    const cpu = num(m[3]);
    const rssKb = num(m[4]);
    if (pid === undefined || ppid === undefined || cpu === undefined || rssKb === undefined) continue;
    procs.push({
      pid,
      ppid,
      name: m[6].trimEnd(),
      user: m[5],
      cpu,
      memory: rssKb * 1024,
    });
  }

  return procs.length > 0 ? ok(procs) : missing(REASON.unreadable);
}

/**
 * Parses one frame from `macosScript` into a `Sample` and updated `MacosFacts`.
 * Slow-changing `@os` facts are carried forward via `previousFacts`.
 */
export function parseMacos(frame: Frame, previousFacts?: MacosFacts): { sample: Sample; facts: MacosFacts } {
  const prev = previousFacts ?? {};
  const at = parseClock(frame.sections.get("clock"));
  const sample = emptySample(at);

  const os = parseOs(frame.sections.get("os"), prev);
  sample.host = os.host;
  sample.cpu = parseCpu(frame.sections.get("cpu"));
  sample.load = parseLoad(frame.sections.get("load"));

  const mem = parseMemory(frame.sections.get("mem"), os.memTotal);
  sample.memory = mem.memory;

  sample.volumes = parseVolumes(frame.sections.get("df"), frame.sections.get("readonly"));
  sample.diskIo = parseDisk(frame.sections.get("disk"));
  sample.net = parseNet(frame.sections.get("net"));

  const gpu = parseGpu(frame.sections.get("gpu"), prev.gpuNames);
  sample.gpus = gpu.gpus;

  const { battery, power } = parseBatteryAndPower(frame.sections.get("battery"));
  sample.battery = battery;
  sample.power = power;

  sample.health = missing(REASON.needsHelper);
  sample.temperatures = missing(REASON.needsHelper);
  sample.fans = missing(REASON.needsHelper);
  sample.processes = parseProcesses(frame.sections.get("ps"));

  const facts: MacosFacts = {
    ...(os.host.ok ? { host: os.host.value } : prev.host ? { host: prev.host } : {}),
    ...(mem.memTotal !== undefined ? { memTotal: mem.memTotal } : {}),
    ...(os.cpuCount !== undefined ? { cpuCount: os.cpuCount } : {}),
    ...(os.clusters ? { clusters: os.clusters } : {}),
    ...(gpu.gpuNames ? { gpuNames: gpu.gpuNames } : {}),
  };

  return { sample, facts };
}
