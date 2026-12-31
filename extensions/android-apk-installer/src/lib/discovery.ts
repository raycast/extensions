import { promises as dns } from "node:dns";
import net from "node:net";
import os from "node:os";
import { arpTable, DeviceKind } from "./adb";
import { collect, isPortOpen } from "./exec";

const DNS_SD = "/usr/bin/dns-sd";
export const CLASSIC_ADB_PORT = 5555;

/** A device seen on the local network. */
export interface FoundDevice {
  host: string;
  /** Port to `adb connect` to, if ADB is listening. */
  adbPort?: number;
  /** Friendly name from Bonjour, e.g. "Living Room TV". */
  name?: string;
  model?: string;
  mac?: string;
  /** Bonjour instance names, used to recognize the device after its IP changes. */
  mdnsNames: string[];
  /** "tv" when it advertises the Android TV Remote service; otherwise unknown until connected. */
  kind?: DeviceKind;
}

interface MdnsService {
  instance: string;
  host: string;
  port: number;
  txt: Record<string, string>;
}

/** Finds Android Devices and anything with ADB reachable over Wi-Fi. Takes about 4 seconds. */
export async function discoverDevices(): Promise<FoundDevice[]> {
  const [remote, remoteV1, cast, adbTls, openHosts] = await Promise.all([
    browseAndResolve("_androidtvremote2._tcp"),
    browseAndResolve("_androidtvremote._tcp"),
    browseAndResolve("_googlecast._tcp"),
    browseAndResolve("_adb-tls-connect._tcp"),
    scanSubnets(CLASSIC_ADB_PORT),
  ]);

  const byHost = new Map<string, FoundDevice>();
  const get = (host: string) => {
    let device = byHost.get(host);
    if (!device) {
      device = { host, mdnsNames: [] };
      byHost.set(host, device);
    }
    return device;
  };

  for (const service of [...remote, ...remoteV1]) {
    const device = get(service.host);
    device.kind = "tv";
    device.name ??= service.instance;
    device.mdnsNames.push(`remote:${service.instance}`);
  }
  for (const service of adbTls) {
    const device = get(service.host);
    device.adbPort ??= service.port;
    device.mdnsNames.push(`adb:${service.instance}`);
  }
  for (const host of openHosts) {
    get(host).adbPort = CLASSIC_ADB_PORT;
  }
  for (const service of cast) {
    if (!byHost.has(service.host)) continue; // only enrich devices/ADB devices; skip speakers and displays
    const device = get(service.host);
    if (service.txt.fn) device.name = service.txt.fn;
    if (service.txt.md) device.model = service.txt.md;
    if (service.txt.id) device.mdnsNames.push(`cast:${service.txt.id}`);
  }

  const macs = await arpTable();
  const ipToMac = Object.fromEntries(Object.entries(macs).map(([mac, ip]) => [ip, mac]));
  for (const device of byHost.values()) {
    device.mac = ipToMac[device.host];
    device.mdnsNames = [...new Set(device.mdnsNames)];
  }

  return [...byHost.values()].sort(
    (a, b) =>
      Number(Boolean(b.adbPort)) - Number(Boolean(a.adbPort)) ||
      Number(b.kind === "tv") - Number(a.kind === "tv") ||
      (a.name ?? a.host).localeCompare(b.name ?? b.host),
  );
}

/** Finds the ADB connect port and Bonjour name of an `adb pair`-ed device. */
export async function findAdbTlsService(host: string): Promise<{ port: number; mdnsName: string } | undefined> {
  const services = await browseAndResolve("_adb-tls-connect._tcp");
  const service = services.find((candidate) => candidate.host === host);
  return service && { port: service.port, mdnsName: `adb:${service.instance}` };
}

async function browseAndResolve(type: string): Promise<MdnsService[]> {
  const instances = await browse(type, 2500);
  const resolved = await Promise.all(instances.map((instance) => resolveService(instance, type)));
  return resolved.filter((service): service is MdnsService => Boolean(service));
}

async function browse(type: string, ms: number): Promise<string[]> {
  const output = await collect(DNS_SD, ["-B", type, "local."], ms);
  const names = new Set<string>();
  for (const line of output.split("\n")) {
    // Timestamp  A/R  Flags  if  Domain  Service Type  Instance Name
    const match = line.match(/^\s*\S+\s+Add\s+\S+\s+\S+\s+\S+\s+\S+\s+(.+?)\s*$/);
    if (match) names.add(match[1]);
  }
  return [...names];
}

async function resolveService(instance: string, type: string): Promise<MdnsService | undefined> {
  const output = await collect(DNS_SD, ["-L", instance, type, "local."], 2000, (text) =>
    /can be reached at .*\n.*\S/.test(text),
  );
  const reached = output.match(/can be reached at (\S+?)\.?:(\d+)/);
  if (!reached) return undefined;
  const txtLine = output.slice(output.indexOf(reached[0])).split("\n")[1] ?? "";
  const host = await ipv4Of(reached[1]);
  if (!host) return undefined;
  return { instance, host, port: Number(reached[2]), txt: parseTxt(txtLine) };
}

function parseTxt(line: string): Record<string, string> {
  const txt: Record<string, string> = {};
  for (const token of line.trim().match(/(?:\\.|[^\s\\])+/g) ?? []) {
    const value = unescapeDnsSd(token);
    const equals = value.indexOf("=");
    if (equals > 0) txt[value.slice(0, equals)] = value.slice(equals + 1);
  }
  return txt;
}

function unescapeDnsSd(value: string): string {
  return value.replace(/\\(\d{3})/g, (_, code: string) => String.fromCharCode(Number(code))).replace(/\\(.)/g, "$1");
}

async function ipv4Of(hostname: string): Promise<string | undefined> {
  if (net.isIPv4(hostname)) return hostname;
  const timeout = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2000));
  const lookup = dns
    .lookup(hostname, { family: 4 })
    .then((result) => result.address)
    .catch(() => undefined);
  return Promise.race([lookup, timeout]);
}

/** The /24 networks of this Mac's Wi-Fi/Ethernet interfaces (other than its own address). */
function localSubnetHosts(): string[] {
  const hosts = new Set<string>();
  const own = new Set<string>();
  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (!name.startsWith("en")) continue;
    for (const address of addresses ?? []) {
      if (address.family !== "IPv4" || address.internal || address.address.startsWith("169.254.")) continue;
      own.add(address.address);
      const prefix = address.address.split(".").slice(0, 3).join(".");
      for (let i = 1; i < 255; i++) hosts.add(`${prefix}.${i}`);
    }
  }
  return [...hosts].filter((host) => !own.has(host));
}

async function scanSubnets(port: number): Promise<string[]> {
  const hosts = localSubnetHosts();
  const open: string[] = [];
  const queue = [...hosts];
  const worker = async () => {
    for (let host = queue.shift(); host; host = queue.shift()) {
      if (await isPortOpen(host, port, 500)) open.push(host);
    }
  };
  await Promise.all(Array.from({ length: 64 }, worker));
  return open;
}
