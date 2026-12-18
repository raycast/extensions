// The one data model every machine uses, whether the numbers came from the local helper, a shell script or SSH. Pure.
//
// Collectors produce a `Sample`: exactly what was read, with counters left as running totals.
// `derive` (derive.ts) turns two samples into a `Snapshot`: what the screens show, with rates worked out.

/** A value, or the reason there isn't one. Never use a made-up zero for something that could not be read. */
export type Reading<T> = { ok: true; value: T } | { ok: false; reason: string };

export const ok = <T>(value: T): Reading<T> => ({ ok: true, value });
export const missing = (reason: string): Reading<never> => ({ ok: false, reason });
export const valueOf = <T>(r: Reading<T> | undefined): T | undefined => (r?.ok ? r.value : undefined);

/** Reasons shown to the user, kept here so the same problem always reads the same way. */
export const REASON = {
  collecting: "Collecting",
  notReported: "Not reported",
  needsHelper: "Needs the helper",
  noBattery: "No battery",
  noFans: "No fans",
  noGpu: "No supported GPU found",
  unreadable: "Could not be read",
} as const;

export type OsKind = "macos" | "linux";
/** Apple core types. M5 calls its fastest cores "Super". */
export type Cluster = "super" | "performance" | "efficiency";
export type Pressure = "normal" | "warning" | "critical";

export type HostInfo = {
  os: OsKind;
  /** "macOS 27.0" or "Debian GNU/Linux 13 (trixie)". */
  osName: string;
  hostname?: string;
  /** "Apple M5" or the Linux CPU model name. */
  chip?: string;
  /** "Mac17,3". */
  model?: string;
  kernel?: string;
  arch?: string;
  /** Milliseconds since 1970. */
  bootAt?: number;
};

/** Running tick totals since boot. Units do not matter, only their ratios. */
export type CpuTicks = { user: number; system: number; idle: number; cluster?: Cluster };

export type CpuSample = {
  /** One entry per logical core. Empty when only a total is known. */
  cores: CpuTicks[];
  total?: CpuTicks;
  /** Set when the source reports percentages directly instead of ticks (remote Macs without the helper). */
  percent?: { user: number; system: number };
  /** Average speed per cluster in MHz. */
  mhz?: Partial<Record<Cluster, number>>;
  /** Average speed of all cores in MHz, for machines without core types. */
  averageMhz?: number;
};

/** Bytes throughout. */
export type Memory = {
  total: number;
  used: number;
  available: number;
  app?: number;
  wired?: number;
  compressed?: number;
  cached?: number;
  pressure?: Pressure;
  swapUsed?: number;
  swapTotal?: number;
};

export type Volume = {
  mount: string;
  name: string;
  fs?: string;
  device?: string;
  total: number;
  /** Total minus available, so shared APFS space is counted. */
  used: number;
  available: number;
  /** A share on another machine. */
  network?: boolean;
  /** A mounted disk image, often full by design. */
  image?: boolean;
  /** Mounted read-only, so being full is not a problem. */
  readOnly?: boolean;
};

/** What a disk reports about its own wear. */
export type DiskHealth = {
  device: string;
  model?: string;
  celsius?: number;
  /** Life left, 100 when new. */
  lifePercent: number;
  /** Totals over the life of the disk, in bytes. */
  read: number;
  written: number;
  powerCycles: number;
  powerOnHours: number;
  unsafeShutdowns: number;
  mediaErrors: number;
  /** The disk itself says something is wrong. */
  failing: boolean;
};

/** Running byte totals since boot. */
export type DiskCounter = {
  device: string;
  read: number;
  write: number;
  /** A disk image or similar, stored on another disk in the list. Its traffic is already counted there. */
  virtual?: boolean;
};
export type NetCounter = { iface: string; rx: number; tx: number };

export type Gpu = {
  name?: string;
  /** Percent, 0 to 100. */
  usage?: number;
  renderer?: number;
  tiler?: number;
  memoryUsed?: number;
  memoryTotal?: number;
  celsius?: number;
  watts?: number;
  mhz?: number;
  cores?: number;
  /** Frames drawn on this machine's screens each second. */
  fps?: number;
};

export type Battery = {
  percent: number;
  charging: boolean;
  onAc: boolean;
  /** Minutes. Left out while the system is still working it out. */
  minutesToEmpty?: number;
  minutesToFull?: number;
  cycles?: number;
  /** Full charge now against the design capacity, 0 to 100. */
  healthPercent?: number;
  celsius?: number;
  /** Positive while charging, negative while draining. */
  watts?: number;
  adapterWatts?: number;
};

export type Power = {
  systemWatts?: number;
  cpuWatts?: number;
  gpuWatts?: number;
  aneWatts?: number;
  dramWatts?: number;
};

export type TemperatureGroup = "cpu" | "gpu" | "memory" | "storage" | "battery" | "other";
export type Temperature = { name: string; group: TemperatureGroup; celsius: number };
export type Fan = { name: string; rpm: number; min?: number; max?: number };

export type Process = {
  pid: number;
  ppid?: number;
  name: string;
  user?: string;
  /** Percent of one core since the last reading, so it can pass 100. The first reading is an average since it started. */
  cpu: number;
  /** Bytes. Resident memory, or the footprint Activity Monitor shows when the helper could read it. */
  memory: number;
  /** Percent of the GPU's time. */
  gpu?: number;
  /** Bytes per second. */
  diskRead?: number;
  diskWrite?: number;
  path?: string;
};

export type Container = { id: string; name: string; image?: string; state: string; cpu?: number; memory?: number };

/** What was read, before any rates are worked out. */
export type Sample = {
  /** The machine's own clock or uptime, in milliseconds. Only used to measure the time between two samples. */
  at: number;
  host: Reading<HostInfo>;
  cpu: Reading<CpuSample>;
  /** 1, 5 and 15 minute load averages. */
  load: Reading<[number, number, number]>;
  memory: Reading<Memory>;
  volumes: Reading<Volume[]>;
  diskIo: Reading<DiskCounter[]>;
  health: Reading<DiskHealth[]>;
  net: Reading<NetCounter[]>;
  gpus: Reading<Gpu[]>;
  battery: Reading<Battery>;
  power: Reading<Power>;
  temperatures: Reading<Temperature[]>;
  fans: Reading<Fan[]>;
  processes: Reading<Process[]>;
  containers: Reading<Container[]>;
};

export type CoreUsage = { usage: number; cluster?: Cluster };
export type Cpu = {
  /** Percent of the whole machine, 0 to 100. */
  usage: number;
  user: number;
  system: number;
  cores: CoreUsage[];
  clusters: Partial<Record<Cluster, number>>;
  mhz?: Partial<Record<Cluster, number>>;
  averageMhz?: number;
};

/** Bytes per second. */
export type DiskRate = { device: string; read: number; write: number; virtual?: boolean };
export type NetRate = { iface: string; rx: number; tx: number };

/** What the screens show. */
export type Snapshot = Omit<Sample, "at" | "cpu" | "diskIo" | "net"> & {
  /** When this Mac received it, in milliseconds since 1970. */
  receivedAt: number;
  cpu: Reading<Cpu>;
  diskIo: Reading<{ read: number; write: number; devices: DiskRate[] }>;
  net: Reading<{ rx: number; tx: number; interfaces: NetRate[] }>;
  /** Bytes each physical interface has moved since the machine started, for the background check's daily totals. */
  netCounters?: NetCounter[];
};

/** A sample with nothing read yet. Collectors start here and fill in what they can. */
export function emptySample(at: number, reason: string = REASON.notReported): Sample {
  const none = missing(reason);
  return {
    at,
    host: none,
    cpu: none,
    load: none,
    memory: none,
    volumes: none,
    diskIo: none,
    health: none,
    net: none,
    gpus: none,
    battery: none,
    power: none,
    temperatures: none,
    fans: none,
    processes: none,
    containers: none,
  };
}
