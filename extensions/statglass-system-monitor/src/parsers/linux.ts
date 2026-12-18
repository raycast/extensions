// Parses frames emitted by `linuxScript` into a `Sample`, carrying slow-changing facts across frames. Pure.
import type { Frame } from "../core/frames";
import {
  type Battery,
  type Container,
  type CpuSample,
  type CpuTicks,
  type DiskCounter,
  type Fan,
  type Gpu,
  type HostInfo,
  type Memory,
  type NetCounter,
  type Power,
  type Pressure,
  type Process,
  type Reading,
  type Sample,
  type Temperature,
  type TemperatureGroup,
  type Volume,
  REASON,
  emptySample,
  missing,
  ok,
} from "../core/snapshot";

/** Slow-changing and baseline values carried from frame to frame. */
export type LinuxFacts = {
  host?: HostInfo;
  clkTck?: number;
  pageSize?: number;
  gpuNames?: string[];
  containers?: Reading<Container[]>;
  prevCpuTotalTicks?: number;
};

const num = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const t = s.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

const nonNeg = (s: string | undefined): number | undefined => {
  const n = num(s);
  return n !== undefined && n >= 0 ? n : undefined;
};

const unquoteShell = (raw: string): string => {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\(["\\$`])/g, "$1");
  }
  return s;
};

function parseClock(body: string | undefined): { at: number; uptimeSec?: number } {
  if (!body) return { at: 0 };
  const first = body.trim().split(/\s+/)[0];
  const sec = nonNeg(first);
  if (sec === undefined) return { at: 0 };
  return { at: Math.round(sec * 1000), uptimeSec: sec };
}

function parseOsAndCpuInfo(
  osBody: string | undefined,
  cpuinfoBody: string | undefined,
  cpuBody: string | undefined,
  prev: LinuxFacts | undefined,
): { host?: HostInfo; clkTck?: number; pageSize?: number } {
  let clkTck = prev?.clkTck;
  let pageSize = prev?.pageSize;
  let osName: string | undefined;
  let releaseName: string | undefined;
  let version: string | undefined;
  let versionId: string | undefined;
  let unameSys: string | undefined;
  let kernel: string | undefined;
  let arch: string | undefined;
  let hostname: string | undefined;
  let bootAt: number | undefined;

  if (osBody) {
    for (const rawLine of osBody.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith("uname=")) {
        const parts = line.slice(6).trim().split(/\s+/);
        unameSys = parts[0] || undefined;
        kernel = parts[1] || undefined;
        arch = parts[2] || undefined;
      } else if (line.startsWith("host=")) {
        const h = line.slice(5).trim();
        if (h) hostname = h;
      } else if (line.startsWith("clktck=")) {
        const v = nonNeg(line.slice(7));
        if (v && v > 0) clkTck = v;
      } else if (line.startsWith("pagesize=")) {
        const v = nonNeg(line.slice(9));
        if (v && v > 0) pageSize = v;
      } else if (line.startsWith("btime ")) {
        const sec = nonNeg(line.slice(6));
        if (sec && sec > 0) bootAt = sec * 1000;
      } else {
        const eq = line.indexOf("=");
        if (eq > 0) {
          const k = line.slice(0, eq).trim();
          const v = unquoteShell(line.slice(eq + 1));
          if (k === "PRETTY_NAME" && v) osName = v;
          else if (k === "NAME" && v) releaseName = v;
          else if (k === "VERSION" && v) version = v;
          else if (k === "VERSION_ID" && v) versionId = v;
        }
      }
    }
    if (!osName) {
      if (releaseName) {
        const ver = version ?? versionId;
        osName = ver ? `${releaseName} ${ver}` : releaseName;
      } else if (unameSys) {
        osName = unameSys;
      }
    }
  }

  if (bootAt === undefined && cpuBody) {
    for (const rawLine of cpuBody.split("\n")) {
      if (rawLine.startsWith("btime ")) {
        const sec = nonNeg(rawLine.slice(6));
        if (sec && sec > 0) {
          bootAt = sec * 1000;
          break;
        }
      }
    }
  }

  let modelName: string | undefined;
  let cpuModel: string | undefined;
  let hardware: string | undefined;
  let processor: string | undefined;
  let cpuinfoModel: string | undefined;
  let dtModel: string | undefined;
  let product: string | undefined;

  if (cpuinfoBody) {
    for (const rawLine of cpuinfoBody.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith("dtmodel=")) {
        const v = line.slice(8).trim();
        if (v) dtModel = v;
      } else if (line.startsWith("product=")) {
        const v = line.slice(8).trim();
        if (v) product = v;
      } else {
        const colon = line.indexOf(":");
        if (colon > 0) {
          const k = line.slice(0, colon).trim().toLowerCase();
          const v = line.slice(colon + 1).trim();
          if (!v) continue;
          if (k === "model name" && !modelName) modelName = v;
          else if (k === "cpu model" && !cpuModel) cpuModel = v;
          else if (k === "hardware" && !hardware) hardware = v;
          else if (k === "processor" && !/^\d+$/.test(v) && !processor) processor = v;
          else if (k === "model" && !cpuinfoModel) cpuinfoModel = v;
        }
      }
    }
  }

  const chip = modelName ?? cpuModel ?? hardware ?? processor;
  const model = dtModel ?? cpuinfoModel ?? product;

  let host: HostInfo | undefined;
  if (osName) {
    host = {
      os: "linux",
      osName,
      ...((hostname ?? prev?.host?.hostname) ? { hostname: hostname ?? prev?.host?.hostname } : {}),
      ...((chip ?? prev?.host?.chip) ? { chip: chip ?? prev?.host?.chip } : {}),
      ...((model ?? prev?.host?.model) ? { model: model ?? prev?.host?.model } : {}),
      ...(kernel ? { kernel } : {}),
      ...(arch ? { arch } : {}),
      ...((bootAt ?? prev?.host?.bootAt) ? { bootAt: bootAt ?? prev?.host?.bootAt } : {}),
    };
  } else if (prev?.host) {
    host = {
      ...prev.host,
      ...(chip ? { chip } : {}),
      ...(model ? { model } : {}),
      ...(bootAt !== undefined ? { bootAt } : {}),
    };
  }

  return { host, clkTck, pageSize };
}

function parseCpu(
  cpuBody: string | undefined,
  freqBody: string | undefined,
): { reading: Reading<CpuSample>; totalTicks?: number } {
  if (!cpuBody) return { reading: missing(REASON.notReported) };
  let total: CpuTicks | undefined;
  let totalTicks: number | undefined;
  const indexedCores: { index: number; ticks: CpuTicks }[] = [];

  for (const rawLine of cpuBody.split("\n")) {
    const line = rawLine.trim();
    if (!line.startsWith("cpu")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 5) continue;
    const label = parts[0];
    const u = nonNeg(parts[1]);
    const nice = nonNeg(parts[2]);
    const sys = nonNeg(parts[3]);
    const id = nonNeg(parts[4]);
    if (u === undefined || nice === undefined || sys === undefined || id === undefined) continue;
    const iowait = nonNeg(parts[5]) ?? 0;
    const irq = nonNeg(parts[6]) ?? 0;
    const softirq = nonNeg(parts[7]) ?? 0;
    const steal = nonNeg(parts[8]) ?? 0;
    // Linux /proc/stat already includes guest and guest_nice inside user and nice.
    const ticks: CpuTicks = {
      user: u + nice,
      system: sys + irq + softirq + steal,
      idle: id + iowait,
    };
    if (label === "cpu") {
      total = ticks;
      totalTicks = ticks.user + ticks.system + ticks.idle;
    } else {
      const m = /^cpu(\d+)$/.exec(label);
      if (m) indexedCores.push({ index: Number(m[1]), ticks });
    }
  }

  if (!total && indexedCores.length === 0) {
    return { reading: missing(REASON.unreadable) };
  }
  indexedCores.sort((a, b) => a.index - b.index);
  const cores = indexedCores.map((c) => c.ticks);

  let averageMhz: number | undefined;
  if (freqBody) {
    const speeds = freqBody.split("\n").flatMap((line) => nonNeg(line) || []);
    if (speeds.length) averageMhz = Math.round(speeds.reduce((a, b) => a + b, 0) / speeds.length / 1000);
  }

  return {
    reading: ok({
      cores,
      ...(total ? { total } : {}),
      ...(averageMhz ? { averageMhz } : {}),
    }),
    totalTicks,
  };
}

function parseLoad(loadBody: string | undefined): Reading<[number, number, number]> {
  if (!loadBody) return missing(REASON.notReported);
  const parts = loadBody.trim().split(/\s+/);
  if (parts.length < 3) return missing(REASON.unreadable);
  const a = nonNeg(parts[0]);
  const b = nonNeg(parts[1]);
  const c = nonNeg(parts[2]);
  if (a === undefined || b === undefined || c === undefined) return missing(REASON.unreadable);
  return ok([a, b, c]);
}

function parsePsiPressure(psiBody: string | undefined): Pressure | undefined {
  if (!psiBody) return undefined;
  let some10: number | undefined;
  let full10: number | undefined;
  for (const line of psiBody.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = /avg10=([0-9.]+)/.exec(trimmed);
    const val = m ? nonNeg(m[1]) : undefined;
    if (val === undefined) continue;
    if (trimmed.startsWith("some ")) some10 = val;
    else if (trimmed.startsWith("full ")) full10 = val;
  }
  if (some10 === undefined && full10 === undefined) return undefined;
  // Thresholds follow Linux PSI / systemd-oomd practice over the 10s window:
  // >=10% full stall or >=40% partial stall indicates active thrashing; >=1% full or >=10% partial warns of reclaim pressure.
  if ((full10 !== undefined && full10 >= 10) || (some10 !== undefined && some10 >= 40)) return "critical";
  if ((full10 !== undefined && full10 >= 1) || (some10 !== undefined && some10 >= 10)) return "warning";
  return "normal";
}

function parseMemory(memBody: string | undefined, psiBody: string | undefined): Reading<Memory> {
  if (!memBody) return missing(REASON.notReported);
  const kb = new Map<string, number>();
  for (const line of memBody.split("\n")) {
    const m = /^([^:]+):\s+(\d+)(?:\s+kB)?$/i.exec(line.trim());
    if (!m) continue;
    const v = nonNeg(m[2]);
    if (v !== undefined) kb.set(m[1].trim(), v);
  }

  const totalKb = kb.get("MemTotal");
  if (totalKb === undefined || totalKb <= 0) return missing(REASON.unreadable);
  const total = totalKb * 1024;

  const cachedKb = kb.get("Cached");
  const buffersKb = kb.get("Buffers");
  const sreclaimableKb = kb.get("SReclaimable");
  const hasCached = cachedKb !== undefined || buffersKb !== undefined || sreclaimableKb !== undefined;
  const cached = hasCached ? ((cachedKb ?? 0) + (buffersKb ?? 0) + (sreclaimableKb ?? 0)) * 1024 : undefined;

  const availKb = kb.get("MemAvailable");
  const freeKb = kb.get("MemFree");
  let available: number;
  if (availKb !== undefined) {
    available = Math.min(total, availKb * 1024);
  } else if (freeKb !== undefined) {
    // Older kernels (<3.14) lack MemAvailable; fall back to MemFree + reclaimable page cache.
    available = Math.min(total, freeKb * 1024 + (cached ?? 0));
  } else {
    return missing(REASON.unreadable);
  }

  const used = Math.max(0, total - available);
  const swapTotalKb = kb.get("SwapTotal");
  const swapFreeKb = kb.get("SwapFree");
  const swapTotal = swapTotalKb !== undefined ? swapTotalKb * 1024 : undefined;
  const swapUsed =
    swapTotal !== undefined && swapFreeKb !== undefined ? Math.max(0, swapTotal - swapFreeKb * 1024) : undefined;
  const pressure = parsePsiPressure(psiBody);

  return ok({
    total,
    used,
    available,
    ...(cached !== undefined ? { cached } : {}),
    ...(pressure !== undefined ? { pressure } : {}),
    ...(swapUsed !== undefined ? { swapUsed } : {}),
    ...(swapTotal !== undefined ? { swapTotal } : {}),
  });
}

const PSEUDO_FS = new Set([
  "tmpfs",
  "devtmpfs",
  "squashfs",
  "proc",
  "sysfs",
  "devpts",
  "cgroup",
  "cgroup2",
  "pstore",
  "efivarfs",
  "bpf",
  "tracefs",
  "debugfs",
  "securityfs",
  "configfs",
  "fusectl",
  "hugetlbfs",
  "mqueue",
  "ramfs",
  "autofs",
  "rpc_pipefs",
  "nfsd",
  "binfmt_misc",
  "nsfs",
  "selinuxfs",
  "rootfs",
  "devfs",
  "fuse.lxcfs",
  "fuse.gvfsd-fuse",
  "fuse.portal",
]);

const PSEUDO_DEV = new Set(["tmpfs", "devtmpfs", "udev", "none", "shm", "cgroup", "cgroup2"]);

const decodeProcEscape = (s: string): string =>
  s.replace(/\\040/g, " ").replace(/\\011/g, "\t").replace(/\\012/g, "\n").replace(/\\134/g, "\\");

type MountInfo = { fs: string; readOnly: boolean };

function parseMountsMap(mountsBody: string | undefined): Map<string, MountInfo> {
  const map = new Map<string, MountInfo>();
  if (!mountsBody) return map;
  for (const line of mountsBody.split("\n")) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 3) {
      // The fourth field holds the mount options, "ro" first for a read-only mount.
      map.set(decodeProcEscape(parts[1]), { fs: parts[2], readOnly: (parts[3] ?? "").split(",").includes("ro") });
    }
  }
  return map;
}

function isPseudoVolume(device: string, fs: string | undefined, mount: string): boolean {
  // Single files that containers mount from outside.
  if (/^\/etc\/(hosts|hostname|resolv\.conf)$/.test(mount)) return true;
  if (fs) {
    if (PSEUDO_FS.has(fs)) return true;
    if ((fs === "overlay" || fs === "aufs") && mount !== "/") return true;
    return false;
  }
  if ((device === "overlay" || device === "aufs") && mount !== "/") return true;
  if (PSEUDO_DEV.has(device)) return true;
  if (device.startsWith("/dev/loop")) return true;
  return false;
}

function parseVolumes(dfBody: string | undefined, mountsBody: string | undefined): Reading<Volume[]> {
  if (!dfBody) return missing(REASON.notReported);
  const mountsMap = parseMountsMap(mountsBody);
  const rawLines = dfBody.split("\n");
  // Rejoin lines wrapped after a long device name if a non-POSIX df output is encountered.
  const lines: string[] = [];
  for (const raw of rawLines) {
    const t = raw.trim();
    if (!t) continue;
    if (lines.length > 0 && /^\s+\S+/.test(raw) && !/\s/.test(lines[lines.length - 1])) {
      lines[lines.length - 1] += " " + t;
    } else {
      lines.push(t);
    }
  }

  let hasTypeCol: boolean | undefined;
  const parsed: Volume[] = [];

  for (const line of lines) {
    if (line.startsWith("Filesystem")) {
      hasTypeCol = /\bType\b/.test(line);
      continue;
    }
    let device: string | undefined;
    let fs: string | undefined;
    let totalKb: number | undefined;
    let availKb: number | undefined;
    let mount: string | undefined;

    const m7 = hasTypeCol !== false ? /^(.+?)\s+(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(?:\d+%|-)\s+(.+)$/.exec(line) : null;
    const m6 = hasTypeCol !== true ? /^(.+?)\s+(\d+)\s+(\d+)\s+(\d+)\s+(?:\d+%|-)\s+(.+)$/.exec(line) : null;

    if (m7) {
      device = m7[1].trim();
      fs = m7[2];
      totalKb = nonNeg(m7[3]);
      availKb = nonNeg(m7[5]);
      mount = m7[6];
    } else if (m6) {
      device = m6[1].trim();
      totalKb = nonNeg(m6[2]);
      availKb = nonNeg(m6[4]);
      mount = m6[5];
      fs = mountsMap.get(mount)?.fs;
    } else {
      continue;
    }

    if (totalKb === undefined || totalKb <= 0 || availKb === undefined || !mount) continue;
    if (isPseudoVolume(device, fs, mount)) continue;

    const total = totalKb * 1024;
    const available = Math.min(total, availKb * 1024);
    const used = Math.max(0, total - available);
    const name = mount === "/" ? "/" : (mount.split("/").filter(Boolean).pop() ?? mount);
    parsed.push({
      mount,
      name,
      ...(fs ? { fs } : {}),
      ...(device ? { device } : {}),
      total,
      used,
      available,
      ...(mountsMap.get(mount)?.readOnly ? { readOnly: true } : {}),
    });
  }

  // Deduplicate bind-mount repeats of one backing device, preferring "/" or the shortest mount path.
  const byDevice = new Map<string, Volume>();
  const order: string[] = [];
  for (const v of parsed) {
    const key = v.device ?? v.mount;
    const existing = byDevice.get(key);
    if (!existing) {
      byDevice.set(key, v);
      order.push(key);
    } else if (v.mount === "/" || (existing.mount !== "/" && v.mount.length < existing.mount.length)) {
      byDevice.set(key, v);
    }
  }

  return ok(order.map((k) => byDevice.get(k)!));
}

function isPartition(device: string): boolean {
  return (
    /^(?:sd|hd|vd|xvd|dasd)[a-z]+\d+$/.test(device) ||
    /^(?:nvme\d+n\d+|mmcblk\d+|loop\d+|nbd\d+|md\d+|rbd\d+|drbd\d+)p\d+$/.test(device) ||
    /^mmcblk\d+(?:boot\d+|rpmb)$/.test(device)
  );
}

function parseDiskIo(diskBody: string | undefined): Reading<DiskCounter[]> {
  if (!diskBody) return missing(REASON.notReported);
  const out: DiskCounter[] = [];
  for (const rawLine of diskBody.split("\n")) {
    const parts = rawLine.trim().split(/\s+/);
    if (parts.length < 10) continue;
    const device = parts[2];
    if (!device || isPartition(device)) continue;
    const readSectors = nonNeg(parts[5]);
    const writeSectors = nonNeg(parts[9]);
    if (readSectors === undefined || writeSectors === undefined) continue;
    const read = readSectors * 512;
    const write = writeSectors * 512;
    if (/^(ram|loop|nbd)\d+$/.test(device) && read === 0 && write === 0) continue;
    out.push({ device, read, write });
  }
  return out.length > 0 ? ok(out) : missing(REASON.notReported);
}

function parseNet(netBody: string | undefined): Reading<NetCounter[]> {
  if (!netBody) return missing(REASON.notReported);
  const out: NetCounter[] = [];
  for (const rawLine of netBody.split("\n")) {
    const colon = rawLine.indexOf(":");
    if (colon < 0) continue;
    const iface = rawLine.slice(0, colon).trim();
    const fields = rawLine
      .slice(colon + 1)
      .trim()
      .split(/\s+/);
    if (!iface || fields.length < 9) continue;
    const rx = nonNeg(fields[0]);
    const tx = nonNeg(fields[8]);
    if (rx === undefined || tx === undefined) continue;
    out.push({ iface, rx, tx });
  }
  return out.length > 0 ? ok(out) : missing(REASON.notReported);
}

function classifyTempGroup(source: string, label: string): TemperatureGroup {
  const s = `${source} ${label}`.toLowerCase();
  if (/(amdgpu|nouveau|radeon|nvidia|i915|\bxe\b|gpu|edge|junction|vram)/.test(s)) return "gpu";
  if (/(coretemp|k10temp|zenpower|cpu|package|tctl|tdie|tccd|x86_pkg_temp|soc_thermal|soc)/.test(s)) return "cpu";
  if (/(spd5118|jc42|dimm|dram|ddr|memory)/.test(s)) return "memory";
  if (/(nvme|drivetemp|sata|hdd|ssd|composite)/.test(s)) return "storage";
  if (/(bat|bq\d|sbs|battery)/.test(s)) return "battery";
  return "other";
}

function parseTemperatures(tempBody: string | undefined): Reading<Temperature[]> {
  if (!tempBody) return missing(REASON.notReported);
  const out: Temperature[] = [];
  for (const rawLine of tempBody.split("\n")) {
    if (!rawLine.trim()) continue;
    const cols = rawLine.split("\t");
    if (cols.length < 5) continue;
    const [kind, source, id, label, rawVal] = cols;
    if (kind !== "hwmon" && kind !== "thermal") continue;
    const milli = num(rawVal);
    if (milli === undefined) continue;
    const celsius = milli / 1000;
    if (celsius <= -100 || celsius >= 200) continue;
    const cleanSource = source.trim();
    const cleanLabel = label.trim();
    const name =
      kind === "thermal"
        ? id.trim() || cleanSource
        : cleanLabel
          ? cleanLabel.toLowerCase().includes(cleanSource.toLowerCase())
            ? cleanLabel
            : `${cleanSource} ${cleanLabel}`
          : `${cleanSource} ${id.trim()}`;
    out.push({
      name,
      group: classifyTempGroup(cleanSource, cleanLabel || id),
      celsius,
    });
  }
  return out.length > 0 ? ok(out) : missing(REASON.notReported);
}

function parseFans(fanBody: string | undefined): Reading<Fan[]> {
  if (fanBody === undefined) return missing(REASON.notReported);
  if (!fanBody.trim()) return missing(REASON.noFans);
  const out: Fan[] = [];
  for (const rawLine of fanBody.split("\n")) {
    if (!rawLine.trim()) continue;
    const cols = rawLine.split("\t");
    if (cols.length < 5 || cols[0] !== "fan") continue;
    const source = cols[1].trim();
    const id = cols[2].trim();
    const label = cols[3].trim();
    const rpm = nonNeg(cols[4]);
    if (rpm === undefined) continue;
    const min = nonNeg(cols[5]);
    const max = nonNeg(cols[6]);
    if (max === 0 && rpm === 0) continue;
    const name = label || (source ? `${source} ${id}` : id);
    out.push({
      name,
      rpm,
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
    });
  }
  return out.length > 0 ? ok(out) : missing(REASON.noFans);
}

const nvNum = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const t = s.trim();
  if (!t || /^\[?(?:n\/a|not supported)\]?$/i.test(t)) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

function parseGpus(
  gpuBody: string | undefined,
  prevNames: string[] | undefined,
): { reading: Reading<Gpu[]>; names: string[] } {
  if (gpuBody === undefined) return { reading: missing(REASON.notReported), names: prevNames ?? [] };
  const gpus: Gpu[] = [];
  const names: string[] = [];

  type DrmBlock = Record<string, string>;
  const drmBlocks: DrmBlock[] = [];
  let currentDrm: DrmBlock | undefined;

  for (const rawLine of gpuBody.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("nv:")) {
      const rest = line.slice(3).trim();
      const parts = rest.split(",");
      if (parts.length >= 7) {
        const tail = parts.slice(parts.length - 6);
        const rawName = parts
          .slice(0, parts.length - 6)
          .join(",")
          .trim();
        const idx = gpus.length;
        const name = rawName && !/^\[?(?:n\/a|not supported)\]?$/i.test(rawName) ? rawName : prevNames?.[idx];
        const usage = nvNum(tail[0]);
        const memUsedMiB = nvNum(tail[1]);
        const memTotalMiB = nvNum(tail[2]);
        const celsius = nvNum(tail[3]);
        const watts = nvNum(tail[4]);
        const mhz = nvNum(tail[5]);
        if (name) names[idx] = name;
        gpus.push({
          ...(name ? { name } : {}),
          ...(usage !== undefined && usage >= 0 ? { usage } : {}),
          ...(memUsedMiB !== undefined && memUsedMiB >= 0 ? { memoryUsed: memUsedMiB * 1024 * 1024 } : {}),
          ...(memTotalMiB !== undefined && memTotalMiB > 0 ? { memoryTotal: memTotalMiB * 1024 * 1024 } : {}),
          ...(celsius !== undefined ? { celsius } : {}),
          ...(watts !== undefined && watts >= 0 ? { watts } : {}),
          ...(mhz !== undefined && mhz >= 0 ? { mhz } : {}),
        });
      }
    } else if (line.startsWith("drm=")) {
      currentDrm = {};
      drmBlocks.push(currentDrm);
    } else if (currentDrm) {
      const eq = line.indexOf("=");
      if (eq > 0) currentDrm[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
  }

  for (const block of drmBlocks) {
    const idx = gpus.length;
    const name = block.name || prevNames?.[idx];
    const usage = nonNeg(block.gpu_busy_percent);
    const memoryUsed = nonNeg(block.mem_info_vram_used);
    const memoryTotal = nonNeg(block.mem_info_vram_total);
    const tempMilli = num(block.temp1_input);
    const celsius =
      tempMilli !== undefined && tempMilli > -100_000 && tempMilli < 200_000 ? tempMilli / 1000 : undefined;
    const powerUw = nonNeg(block.power1_average) ?? nonNeg(block.power1_input);
    const watts = powerUw !== undefined ? powerUw / 1e6 : undefined;
    const freqHz = nonNeg(block.freq1_input);
    const mhz = freqHz !== undefined ? Math.round(freqHz / 1e6) : undefined;
    if (name) names[idx] = name;
    if (
      usage !== undefined ||
      memoryUsed !== undefined ||
      memoryTotal !== undefined ||
      celsius !== undefined ||
      watts !== undefined ||
      mhz !== undefined
    ) {
      gpus.push({
        ...(name ? { name } : {}),
        ...(usage !== undefined ? { usage } : {}),
        ...(memoryUsed !== undefined ? { memoryUsed } : {}),
        ...(memoryTotal !== undefined && memoryTotal > 0 ? { memoryTotal } : {}),
        ...(celsius !== undefined ? { celsius } : {}),
        ...(watts !== undefined ? { watts } : {}),
        ...(mhz !== undefined ? { mhz } : {}),
      });
    }
  }

  return gpus.length > 0 ? { reading: ok(gpus), names } : { reading: missing(REASON.noGpu), names: prevNames ?? [] };
}

function parsePowerAndBattery(
  powerBody: string | undefined,
  gpus: Reading<Gpu[]>,
): { battery: Reading<Battery>; power: Reading<Power> } {
  const supplies: Record<string, string>[] = [];
  let current: Record<string, string> | undefined;

  if (powerBody) {
    for (const rawLine of powerBody.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith("dev=")) {
        current = {};
        supplies.push(current);
        continue;
      }
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (k === "POWER_SUPPLY_NAME" && (!current || k in current)) {
        current = {};
        supplies.push(current);
      }
      if (!current) {
        current = {};
        supplies.push(current);
      }
      current[k] = v;
    }
  }

  let hasMains = false;
  let mainsOnline = false;
  let adapterWatts: number | undefined;
  let chosenBat: Record<string, string> | undefined;

  for (const s of supplies) {
    const type = s.POWER_SUPPLY_TYPE;
    if (type === "Mains" || type === "USB") {
      hasMains = true;
      if (s.POWER_SUPPLY_ONLINE === "1") {
        mainsOnline = true;
        const limitUw = nonNeg(s.POWER_SUPPLY_INPUT_POWER_LIMIT);
        if (limitUw && limitUw > 0) adapterWatts = limitUw / 1e6;
        else {
          const vmax = nonNeg(s.POWER_SUPPLY_VOLTAGE_MAX);
          const cmax = nonNeg(s.POWER_SUPPLY_CURRENT_MAX);
          if (vmax && cmax) adapterWatts = (vmax * cmax) / 1e12;
        }
      }
    } else if (type === "Battery" && !chosenBat) {
      if (s.POWER_SUPPLY_PRESENT === "0") continue;
      if (s.POWER_SUPPLY_SCOPE === "Device") continue;
      chosenBat = s;
    }
  }

  let batteryReading: Reading<Battery> =
    powerBody === undefined ? missing(REASON.notReported) : missing(REASON.noBattery);
  let dischargingWatts: number | undefined;

  if (chosenBat) {
    const energyNow = nonNeg(chosenBat.POWER_SUPPLY_ENERGY_NOW);
    const energyFull = nonNeg(chosenBat.POWER_SUPPLY_ENERGY_FULL);
    const energyDesign = nonNeg(chosenBat.POWER_SUPPLY_ENERGY_FULL_DESIGN);
    const chargeNow = nonNeg(chosenBat.POWER_SUPPLY_CHARGE_NOW);
    const chargeFull = nonNeg(chosenBat.POWER_SUPPLY_CHARGE_FULL);
    const chargeDesign = nonNeg(chosenBat.POWER_SUPPLY_CHARGE_FULL_DESIGN);

    let percent = nonNeg(chosenBat.POWER_SUPPLY_CAPACITY);
    if (percent === undefined) {
      if (energyNow !== undefined && energyFull && energyFull > 0) percent = (energyNow / energyFull) * 100;
      else if (chargeNow !== undefined && chargeFull && chargeFull > 0) percent = (chargeNow / chargeFull) * 100;
    }

    if (percent !== undefined) {
      percent = Math.min(100, Math.max(0, percent));
      const status = chosenBat.POWER_SUPPLY_STATUS ?? "";
      const charging = status === "Charging";
      const onAc = hasMains ? mainsOnline : charging || status === "Full" || status === "Not charging";

      const cycles = nonNeg(chosenBat.POWER_SUPPLY_CYCLE_COUNT);
      let healthPercent: number | undefined;
      if (energyFull !== undefined && energyDesign && energyDesign > 0) {
        healthPercent = Math.min(100, Math.round((energyFull / energyDesign) * 1000) / 10);
      } else if (chargeFull !== undefined && chargeDesign && chargeDesign > 0) {
        healthPercent = Math.min(100, Math.round((chargeFull / chargeDesign) * 1000) / 10);
      }

      const rawTemp = num(chosenBat.POWER_SUPPLY_TEMP);
      const celsius = rawTemp !== undefined && rawTemp > -500 && rawTemp < 1500 ? rawTemp / 10 : undefined;

      const powerUw = num(chosenBat.POWER_SUPPLY_POWER_NOW);
      const currentUa = num(chosenBat.POWER_SUPPLY_CURRENT_NOW);
      const voltageUv = nonNeg(chosenBat.POWER_SUPPLY_VOLTAGE_NOW);
      const rawWatts =
        powerUw !== undefined
          ? Math.abs(powerUw) / 1e6
          : currentUa !== undefined && voltageUv !== undefined
            ? (Math.abs(currentUa) * voltageUv) / 1e12
            : undefined;
      let watts: number | undefined;
      if (rawWatts !== undefined) {
        if (rawWatts === 0) watts = 0;
        else if (charging) watts = rawWatts;
        else if (status === "Discharging") watts = -rawWatts;
      }
      if (!onAc && watts !== undefined && watts < 0) dischargingWatts = -watts;

      let minutesToEmpty: number | undefined;
      let minutesToFull: number | undefined;
      if (status === "Discharging") {
        const sec =
          nonNeg(chosenBat.POWER_SUPPLY_TIME_TO_EMPTY_NOW) ?? nonNeg(chosenBat.POWER_SUPPLY_TIME_TO_EMPTY_AVG);
        if (sec && sec > 0) minutesToEmpty = Math.round(sec / 60);
        else if (energyNow !== undefined && powerUw && Math.abs(powerUw) > 0) {
          minutesToEmpty = Math.round((energyNow / Math.abs(powerUw)) * 60);
        } else if (chargeNow !== undefined && currentUa && Math.abs(currentUa) > 0) {
          minutesToEmpty = Math.round((chargeNow / Math.abs(currentUa)) * 60);
        }
      } else if (charging) {
        const sec = nonNeg(chosenBat.POWER_SUPPLY_TIME_TO_FULL_NOW) ?? nonNeg(chosenBat.POWER_SUPPLY_TIME_TO_FULL_AVG);
        if (sec && sec > 0) minutesToFull = Math.round(sec / 60);
        else if (energyNow !== undefined && energyFull && energyFull > energyNow && powerUw && Math.abs(powerUw) > 0) {
          minutesToFull = Math.round(((energyFull - energyNow) / Math.abs(powerUw)) * 60);
        } else if (
          chargeNow !== undefined &&
          chargeFull &&
          chargeFull > chargeNow &&
          currentUa &&
          Math.abs(currentUa) > 0
        ) {
          minutesToFull = Math.round(((chargeFull - chargeNow) / Math.abs(currentUa)) * 60);
        }
      }

      batteryReading = ok({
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
      });
    }
  }

  let gpuWatts: number | undefined;
  if (gpus.ok) {
    const withWatts = gpus.value.filter((g) => g.watts !== undefined);
    if (withWatts.length > 0) gpuWatts = withWatts.reduce((sum, g) => sum + g.watts!, 0);
  }

  const powerReading: Reading<Power> =
    dischargingWatts !== undefined || gpuWatts !== undefined
      ? ok({
          ...(dischargingWatts !== undefined ? { systemWatts: dischargingWatts } : {}),
          ...(gpuWatts !== undefined ? { gpuWatts } : {}),
        })
      : missing(REASON.notReported);

  return { battery: batteryReading, power: powerReading };
}

/** Rows are: pid, parent, total ticks, ticks since the last frame or "-", start tick, memory pages, user, name. */
function parseProcesses(
  body: string | undefined,
  ctx: { uptimeSec?: number; clkTck?: number; pageSize?: number; tickGap?: number; cores: number },
): Reading<Process[]> {
  if (body === undefined) return missing(REASON.notReported);
  const out: Process[] = [];
  for (const line of body.split("\n")) {
    const cols = line.split("\t");
    if (cols.length < 8) continue;
    const [pid, ppid, ticks, recent, start, pages] = cols.slice(0, 6).map(nonNeg);
    const name = cols.slice(7).join(" ").trim();
    if (pid === undefined || ticks === undefined || pages === undefined || !name || !ctx.pageSize) continue;
    let cpu: number | undefined;
    if (recent !== undefined && ctx.tickGap) cpu = (recent / ctx.tickGap) * ctx.cores * 100;
    else if (ctx.uptimeSec !== undefined && ctx.clkTck && start !== undefined) {
      const age = ctx.uptimeSec - start / ctx.clkTck;
      if (age > 0) cpu = (ticks / ctx.clkTck / age) * 100;
    }
    if (cpu === undefined) continue;
    const user = cols[6] === "-" ? undefined : cols[6];
    out.push({
      pid,
      ...(ppid !== undefined && { ppid }),
      name,
      ...(user && { user }),
      // Ticks are counted a moment after the CPU total, so a busy process can come out slightly over the maximum.
      cpu: Math.round(Math.min(cpu, ctx.cores * 100) * 10) / 10,
      memory: pages * ctx.pageSize,
    });
  }
  out.sort((a, b) => b.cpu - a.cpu || b.memory - a.memory);
  return out.length ? ok(out) : missing(REASON.unreadable);
}

function parseContainers(body: string | undefined, previous: Reading<Container[]> | undefined): Reading<Container[]> {
  if (body === undefined) return previous ?? missing(REASON.notReported);
  let rc: number | undefined;
  const containers: Container[] = [];

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("rc=")) {
      rc = num(line.slice(3));
      continue;
    }
    const cols = rawLine.split("\t");
    if (cols.length < 4) continue;
    const id = cols[0].trim();
    const name = cols[1].trim();
    const image = cols[2].trim();
    const state = cols[3].trim();
    if (!id || !name || !state) continue;
    containers.push({ id, name, ...(image ? { image } : {}), state });
  }

  if (rc !== undefined && rc !== 0) return missing(REASON.unreadable);
  if (rc === undefined && containers.length === 0) return missing(REASON.notReported);
  return ok(containers);
}

/** Parse one complete Linux collector frame into a `Sample` and updated `LinuxFacts`. */
export function parseLinux(frame: Frame, previousFacts?: LinuxFacts): { sample: Sample; facts: LinuxFacts } {
  const s = frame.sections;
  const { at, uptimeSec } = parseClock(s.get("clock"));
  const sample = emptySample(at);

  const osBody = s.get("os");
  const cpuinfoBody = s.get("cpuinfo");
  const cpuBody = s.get("cpu");
  const { host, clkTck, pageSize } = parseOsAndCpuInfo(osBody, cpuinfoBody, cpuBody, previousFacts);
  if (host) sample.host = ok(host);

  const cpu = parseCpu(cpuBody, s.get("freq"));
  sample.cpu = cpu.reading;
  sample.load = parseLoad(s.get("load"));
  sample.memory = parseMemory(s.get("mem"), s.get("psi"));
  sample.volumes = parseVolumes(s.get("df"), s.get("mounts"));
  sample.diskIo = parseDiskIo(s.get("disk"));
  sample.net = parseNet(s.get("net"));
  sample.temperatures = parseTemperatures(s.get("temp"));
  sample.fans = parseFans(s.get("fan"));

  const gpus = parseGpus(s.get("gpu"), previousFacts?.gpuNames);
  sample.gpus = gpus.reading;

  const { battery, power } = parsePowerAndBattery(s.get("power"), sample.gpus);
  sample.battery = battery;
  sample.power = power;

  const before = previousFacts?.prevCpuTotalTicks;
  sample.processes = parseProcesses(s.get("ps"), {
    uptimeSec,
    clkTck,
    pageSize,
    tickGap: cpu.totalTicks !== undefined && before !== undefined ? Math.max(0, cpu.totalTicks - before) : undefined,
    cores: (sample.cpu.ok && sample.cpu.value.cores.length) || 1,
  });

  const containers = parseContainers(s.get("containers"), previousFacts?.containers);
  sample.containers = containers;

  const facts: LinuxFacts = {
    ...(host ? { host } : {}),
    ...(clkTck !== undefined ? { clkTck } : {}),
    ...(pageSize !== undefined ? { pageSize } : {}),
    ...(gpus.names.length > 0 ? { gpuNames: gpus.names } : {}),
    ...(s.has("containers") || previousFacts?.containers ? { containers } : {}),
    ...(cpu.totalTicks !== undefined ? { prevCpuTotalTicks: cpu.totalTicks } : {}),
  };

  return { sample, facts };
}
