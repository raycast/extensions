// Turns two samples from one machine into the snapshot the screens show. The only place rates are worked out. Pure.
import {
  type Cluster,
  type CoreUsage,
  type Cpu,
  type CpuSample,
  type CpuTicks,
  type DiskRate,
  type NetRate,
  type Reading,
  type Sample,
  type Snapshot,
  REASON,
  missing,
  ok,
} from "./snapshot";

/** Shorter gaps make rates jumpy; longer ones mean the Mac slept or the link was down, so the average says nothing. */
const MIN_GAP_MS = 200;
const MAX_GAP_MS = 30_000;

type Share = { usage: number; user: number; system: number };

function share(prev: CpuTicks, next: CpuTicks): Share | undefined {
  const user = next.user - prev.user;
  const system = next.system - prev.system;
  const idle = next.idle - prev.idle;
  const total = user + system + idle;
  // A counter that went backwards means a reboot or a wrapped counter: wait for the next sample.
  if (user < 0 || system < 0 || idle < 0 || total <= 0) return undefined;
  return { usage: ((user + system) / total) * 100, user: (user / total) * 100, system: (system / total) * 100 };
}

const sum = (cores: CpuTicks[]): CpuTicks =>
  cores.reduce((a, c) => ({ user: a.user + c.user, system: a.system + c.system, idle: a.idle + c.idle }), {
    user: 0,
    system: 0,
    idle: 0,
  });

const speed = (c: CpuSample) => ({
  ...(c.mhz && { mhz: c.mhz }),
  ...(c.averageMhz !== undefined && { averageMhz: c.averageMhz }),
});

function deriveCpu(prev: Sample | undefined, next: Sample): Reading<Cpu> {
  if (!next.cpu.ok) return next.cpu;
  const now = next.cpu.value;
  if (now.percent) {
    const { user, system } = now.percent;
    return ok({ usage: Math.min(100, user + system), user, system, cores: [], clusters: {}, ...speed(now) });
  }
  if (!prev?.cpu.ok) return missing(REASON.collecting);
  const before = prev.cpu.value;
  const sameCores = before.cores.length === now.cores.length;
  const whole =
    before.total && now.total
      ? share(before.total, now.total)
      : sameCores && now.cores.length
        ? share(sum(before.cores), sum(now.cores))
        : undefined;
  if (!whole) return missing(REASON.collecting);

  const cores: CoreUsage[] = [];
  const groups = new Map<Cluster, { before: CpuTicks[]; now: CpuTicks[] }>();
  if (sameCores) {
    now.cores.forEach((core, i) => {
      cores.push({ usage: share(before.cores[i], core)?.usage ?? 0, cluster: core.cluster });
      if (!core.cluster) return;
      const g = groups.get(core.cluster) ?? { before: [], now: [] };
      g.before.push(before.cores[i]);
      g.now.push(core);
      groups.set(core.cluster, g);
    });
  }
  const clusters: Partial<Record<Cluster, number>> = {};
  for (const [name, g] of groups) {
    const s = share(sum(g.before), sum(g.now));
    if (s) clusters[name] = s.usage;
  }
  return ok({ ...whole, cores, clusters, ...speed(now) });
}

/** Per-second rates for counters matched by key. Devices that are new, gone or reset are left out of this round. */
function rates<T>(
  prev: T[],
  next: T[],
  seconds: number,
  key: (t: T) => string,
  a: (t: T) => number,
  b: (t: T) => number,
): { key: string; a: number; b: number }[] {
  const before = new Map(prev.map((p) => [key(p), p]));
  const out: { key: string; a: number; b: number }[] = [];
  for (const n of next) {
    const p = before.get(key(n));
    if (!p) continue;
    const da = a(n) - a(p);
    const db = b(n) - b(p);
    if (da < 0 || db < 0) continue;
    out.push({ key: key(n), a: da / seconds, b: db / seconds });
  }
  return out;
}

/** Virtual and tunnel interfaces carry traffic that a physical one already counts, so totals leave them out. */
export function isPhysicalInterface(iface: string): boolean {
  return !/^(lo|gif|stf|anpi|ap\d|awdl|llw|utun|bridge|vmenet|nan|ipsec|ppp|tun|tap|tailscale|wg|docker|br-|veth|virbr|cni|flannel|cali|dummy|sit|ip6tnl|gre|erspan|ifb)/.test(
    iface,
  );
}

/** Disks whose traffic is already counted by the disk below them. */
export function isPhysicalDisk(device: string): boolean {
  return !/^(loop|ram|zram|dm-|md|sr|fd|nbd)/.test(device);
}

/** `maxGapMs`: the background check compares with its own last run, a minute ago, for an average over that minute. */
export function derive(prev: Sample | undefined, next: Sample, receivedAt: number, maxGapMs = MAX_GAP_MS): Snapshot {
  const { at, diskIo, net, ...rest } = next;
  const gap = prev ? at - prev.at : 0;
  const usable = prev && gap >= MIN_GAP_MS && gap <= maxGapMs ? prev : undefined;
  const seconds = gap / 1000;

  let diskOut: Snapshot["diskIo"];
  if (!diskIo.ok) diskOut = diskIo;
  else if (!usable?.diskIo.ok) diskOut = missing(REASON.collecting);
  else {
    const virtual = new Set(diskIo.value.filter((d) => d.virtual || !isPhysicalDisk(d.device)).map((d) => d.device));
    const devices: DiskRate[] = rates(
      usable.diskIo.value,
      diskIo.value,
      seconds,
      (d) => d.device,
      (d) => d.read,
      (d) => d.write,
    ).map((r) => ({ device: r.key, read: r.a, write: r.b, ...(virtual.has(r.key) && { virtual: true }) }));
    const physical = devices.filter((d) => !d.virtual);
    diskOut = ok({
      read: physical.reduce((t, d) => t + d.read, 0),
      write: physical.reduce((t, d) => t + d.write, 0),
      devices,
    });
  }

  let netOut: Snapshot["net"];
  if (!net.ok) netOut = net;
  else if (!usable?.net.ok) netOut = missing(REASON.collecting);
  else {
    const interfaces: NetRate[] = rates(
      usable.net.value,
      net.value,
      seconds,
      (n) => n.iface,
      (n) => n.rx,
      (n) => n.tx,
    ).map((r) => ({ iface: r.key, rx: r.a, tx: r.b }));
    const physical = interfaces.filter((n) => isPhysicalInterface(n.iface));
    netOut = ok({
      rx: physical.reduce((t, n) => t + n.rx, 0),
      tx: physical.reduce((t, n) => t + n.tx, 0),
      interfaces,
    });
  }

  const counters = net.ok ? net.value.filter((n) => isPhysicalInterface(n.iface)) : undefined;
  return {
    ...rest,
    receivedAt,
    cpu: deriveCpu(usable, next),
    diskIo: diskOut,
    net: netOut,
    ...(counters?.length && { netCounters: counters }),
  };
}
