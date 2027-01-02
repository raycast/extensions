import { resolveCli, tailscale, tailscaleSync } from "./cli";
import { firstLine, NotConnectedError } from "./cli-errors";
import type {
  Derp,
  DerpRegion,
  Device,
  Location,
  NetcheckResponse,
  Service,
  StatusDevice,
  StatusResponse,
} from "./types";

const MULLVAD_DEVICE_TAG = "tag:mullvad-exit-node";
const UP_TIMEOUT_MS = 30_000;

export async function getRawStatus(peers = true): Promise<StatusResponse> {
  return JSON.parse(await tailscale(["status", "--json", `--peers=${peers}`])) as StatusResponse;
}

export function isOnline(status: StatusResponse | undefined): boolean {
  return status?.BackendState === "Running" && !!status.Self?.Online;
}

export async function getStatus(peers = true): Promise<StatusResponse> {
  const status = await getRawStatus(peers);
  if (!isOnline(status)) throw new NotConnectedError();
  return status;
}

/** For widgets, whose actions and renders are cut off after about 30 seconds. */
export function getStatusSync(timeout: number): StatusResponse {
  const status = JSON.parse(tailscaleSync(["status", "--json"], resolveCli().path, timeout)) as StatusResponse;
  if (!isOnline(status)) throw new NotConnectedError();
  return status;
}

export async function isConnected(): Promise<boolean> {
  try {
    await getStatus(false);
    return true;
  } catch (error) {
    if (error instanceof NotConnectedError) return false;
    throw error;
  }
}

export function connectionLabel(status: StatusResponse | undefined): string {
  if (isOnline(status)) return "Connected";
  switch (status?.BackendState) {
    case "Running":
      return "Reconnecting";
    case "Stopped":
      return "Disconnected";
    case "NeedsLogin":
      return "Logged out";
    case "NeedsMachineAuth":
      return "Waiting for approval";
    case "InUseOtherUser":
      return "In use by another user";
    default:
      return "Starting";
  }
}

/** `tailscale up` returns before the device is online, so this waits for status to agree. */
export async function connectAndWait(onlineTimeoutMs = 5_000): Promise<StatusResponse> {
  await tailscale(["up"], { timeout: UP_TIMEOUT_MS });
  const deadline = performance.now() + onlineTimeoutMs;
  for (;;) {
    try {
      return await getStatus(false);
    } catch (error) {
      if (performance.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

export type Account = {
  id: string;
  active: boolean;
  name: string;
  tailnet: string | undefined;
};

/**
 * Parses `tailscale switch --list`. Newer CLIs print an `ID Tailnet Account`
 * table; older ones print `<tailnet> <account>`, `<id> <account>` or just the
 * account. The active account carries a trailing `*`.
 */
export function parseAccounts(output: string): Account[] {
  const lines = output.split("\n");
  if (lines[0]?.startsWith("ID")) lines.shift();
  return lines.flatMap((line): Account[] => {
    const columns = line.split(" ").filter(Boolean);
    if (columns.length === 0) return [];
    const last = columns[columns.length - 1];
    const name = last.replace(/\*$/, "");
    const active = last.endsWith("*");
    if (columns.length >= 3) return [{ id: columns[0], name, active, tailnet: columns[1] }];
    if (columns.length === 2) {
      const firstIsId = /^\d+$/.test(columns[0]);
      return firstIsId
        ? [{ id: columns[0], name, active, tailnet: undefined }]
        : [{ id: name, name, active, tailnet: columns[0] }];
    }
    return [{ id: name, name, active, tailnet: undefined }];
  });
}

export async function getAccounts(): Promise<Account[]> {
  return parseAccounts(await tailscale(["switch", "--list"]));
}

export function accountLabeler(accounts: Account[]): (account: Account) => string {
  const multipleTailnets = new Set(accounts.map((a) => a.tailnet).filter(Boolean)).size > 1;
  return (account) => (multipleTailnets && account.tailnet ? `${account.name} on ${account.tailnet}` : account.name);
}

export async function switchAccount(account: Account): Promise<void> {
  const output = await tailscale(["switch", account.id]);
  if (!output.includes("Success") && !output.includes("Already")) {
    throw new Error(firstLine(output) || `Couldn’t switch to ${account.name}`);
  }
}

export async function setExitNode(node: Device | undefined, allowLAN: boolean): Promise<void> {
  await tailscale(["set", `--exit-node=${node?.dns ?? ""}`, `--exit-node-allow-lan-access=${allowLAN}`]);
}

type ServiceResponse = {
  Name: string;
  Addrs: string[];
  Ports: string[];
  Hostname: string;
  DisplayName?: string;
  Type?: string;
};

export async function getServices(): Promise<Service[]> {
  const services = JSON.parse(await tailscale(["service", "list", "--json"])) as ServiceResponse[];
  return services.map((service) => ({
    name: service.Name.replace(/^svc:/, ""),
    addresses: service.Addrs,
    hostname: service.Hostname,
    ports: service.Ports,
    displayName: service.DisplayName,
    type: service.Type?.toLowerCase(),
  }));
}

export async function pingPeer(address: string): Promise<string> {
  await getStatus(false);
  try {
    return firstLine(
      await tailscale(["ping", "--c=1", "--until-direct=false", "--timeout=5s", address], { timeout: 8_000 }),
    );
  } catch (error) {
    if (error instanceof Error) {
      const message = error.message.replace(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2} /gm, "");
      if (message !== error.message) throw new Error(message, { cause: error });
    }
    throw error;
  }
}

export async function getNetcheck(): Promise<NetcheckResponse> {
  return JSON.parse(await tailscale(["netcheck", "--format", "json"])) as NetcheckResponse;
}

/** Relies on a debug command, so the shape of its output may change. */
export async function getDerpMap(): Promise<Record<string, DerpRegion>> {
  return JSON.parse(await tailscale(["debug", "netmap"])).DERPMap.Regions;
}

function nanosecondsToMs(ns: number | undefined): string | undefined {
  return ns ? (ns / 1_000_000).toFixed(1) : undefined;
}

export function buildDerps(netcheck: NetcheckResponse, derpMap: Record<string, DerpRegion>): Derp[] {
  return Object.keys(netcheck.RegionLatency)
    .filter((id) => derpMap[id])
    .map((id) => ({
      id,
      code: derpMap[id].RegionCode,
      name: derpMap[id].RegionName,
      latency: nanosecondsToMs(netcheck.RegionLatency[id]),
      latencies: {
        v4: nanosecondsToMs(netcheck.RegionV4Latency[id]),
        v6: nanosecondsToMs(netcheck.RegionV6Latency[id]),
      },
      nodes: derpMap[id].Nodes,
    }))
    .sort((a, b) => {
      if (a.latency && b.latency) return parseFloat(a.latency) - parseFloat(b.latency);
      if (a.latency) return -1;
      if (b.latency) return 1;
      return 0;
    });
}

/** Go's zero time.Time, which status reports for a device that has never been seen. */
const GO_ZERO_TIME_YEAR = 1;

function parseLastSeen(value: string | undefined): Date | undefined {
  const date = value ? new Date(value) : undefined;
  return date && !isNaN(date.getTime()) && date.getUTCFullYear() > GO_ZERO_TIME_YEAR ? date : undefined;
}

function toDevice(node: StatusDevice, status: StatusResponse, self: boolean): Device {
  const dns = node.DNSName ?? "";
  return {
    self,
    key: node.ID,
    // Nodes that never finished registering report an empty DNSName and HostName.
    name: dns.split(".")[0] || node.HostName || "Unnamed device",
    userid: String(node.UserID),
    loginName: status.User?.[String(node.UserID)]?.LoginName,
    dns,
    magicDNS: dns.replace(/\.$/, ""),
    ipv4: node.TailscaleIPs?.[0],
    ipv6: node.TailscaleIPs?.[1],
    os: node.OS === "linux" ? "Linux" : node.OS,
    online: node.Online,
    lastseen: parseLastSeen(node.LastSeen),
    exitnode: node.ExitNode,
    exitnodeoption: node.ExitNodeOption,
    ssh: (node.sshHostKeys?.length ?? 0) > 0,
    tags: node.Tags,
    location: self ? undefined : node.Location,
  };
}

export function getDevices(status: StatusResponse): Device[] {
  return [
    toDevice(status.Self, status, true),
    ...Object.values(status.Peer ?? {}).map((peer) => toDevice(peer, status, false)),
  ];
}

export function sortDevices(devices: Device[]): Device[] {
  return devices.sort(
    (a, b) => Number(b.self) - Number(a.self) || Number(b.online) - Number(a.online) || a.name.localeCompare(b.name),
  );
}

export function isMullvad(device: Device): boolean {
  return !!device.tags?.includes(MULLVAD_DEVICE_TAG);
}

export function placeName(location: Location): string {
  return `${location.City}, ${location.Country}`;
}

export function countryFlag(code: string | undefined): string | undefined {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return undefined;
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
