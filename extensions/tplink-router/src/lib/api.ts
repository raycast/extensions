import { Cache } from "@raycast/api";
import { RouterClient, RouterError } from "./client";
import { rsaEncrypt } from "./crypto";
import { routerAddress } from "./session";
import {
  isEmptyMac,
  isIPv4,
  isLocallyAdministered,
  normalizeMac,
  normalizePort,
  presentIp,
  sameMac,
  toBool,
  toNumber,
} from "./net";

type Json = Record<string, unknown>;

// ---------- Types ----------

export type Band = "2.4 GHz" | "5 GHz" | "6 GHz" | "MLO";
export type NetworkKind = "wired" | "main" | "guest" | "iot" | "unknown";

export interface ConnectionType {
  kind: NetworkKind;
  band?: Band;
}

export interface ConnectedDevice {
  mac: string;
  ip?: string;
  hostname: string;
  connection: ConnectionType;
  active: boolean;
  downSpeed?: number;
  upSpeed?: number;
  txRate?: number;
  rxRate?: number;
  onlineTime?: number;
  trafficUsage?: number;
  signal?: number;
  packetsSent?: number;
  packetsReceived?: number;
}

export interface RouterStatus {
  internetStatus?: string;
  wanConnectionType?: string;
  wanConnected?: boolean;
  wanMac?: string;
  wanIp?: string;
  wanGateway?: string;
  wanUptime?: number;
  wanIpv6Enabled?: boolean;
  wanIpv6?: string;
  lanMac?: string;
  lanIp?: string;
  lanDhcpEnabled?: boolean;
  cpuUsage?: number;
  memUsage?: number;
  wiredTotal: number;
  wifiTotal: number;
  guestTotal: number;
  iotTotal: number;
  devices: ConnectedDevice[];
  /** Wi-Fi forms this router has (wireless_2g, guest_5g …) with their on/off state. */
  wifiForms: { form: WifiForm; enabled: boolean }[];
  /** Everything admin/status?form=all returned, for the Status page's per-band details. */
  raw: Json;
}

export interface Firmware {
  model: string;
  hardwareVersion: string;
  firmwareVersion: string;
}

export interface Ipv4Status {
  wanMac?: string;
  wanIp?: string;
  wanGateway?: string;
  wanNetmask?: string;
  wanConnectionType?: string;
  wanPrimaryDns?: string;
  wanSecondaryDns?: string;
  lanMac?: string;
  lanIp?: string;
  lanNetmask?: string;
  lanDhcpEnabled?: boolean;
  remoteManagement?: boolean;
}

export interface Ipv6Status {
  enabled?: boolean;
  connectionType?: string;
  address?: string;
  gateway?: string;
  primaryDns?: string;
  secondaryDns?: string;
  connectionStatus?: string;
  sitePrefix?: string;
}

export interface PortStatus {
  port: number;
  linkUp?: boolean;
  speed?: number;
  duplex?: "full" | "half";
}

export const WIFI_FORMS = [
  "wireless_2g",
  "wireless_5g",
  "wireless_5g_2",
  "wireless_6g",
  "guest_2g",
  "guest_5g",
  "guest_5g_2",
  "guest_6g",
  "iot_2g",
  "iot_5g",
  "iot_6g",
] as const;
export type WifiForm = (typeof WIFI_FORMS)[number];

export interface WifiNetwork {
  form: WifiForm;
  enabled: boolean;
  ssid: string;
  hidden?: boolean;
  encryption?: string;
  password?: string;
  channel?: number;
  mode?: string;
  width?: string;
  txPower?: string;
  portalEnabled?: boolean;
}

export interface WifiChanges {
  enabled?: boolean;
  ssid?: string;
  password?: string;
  hidden?: boolean;
}

export interface DhcpSettings {
  enabled?: boolean;
  startIp?: string;
  endIp?: string;
  leaseTime?: string;
  gateway?: string;
  primaryDns?: string;
  secondaryDns?: string;
  domain?: string;
  raw: Json;
}

export interface Reservation {
  mac: string;
  ip: string;
  name: string;
  enabled: boolean;
}

export interface DhcpLease {
  mac: string;
  ip: string;
  name: string;
  leaseTime: string;
}

export interface PortForward {
  name: string;
  ip: string;
  externalPort: string;
  internalPort: string;
  protocol: "TCP" | "UDP" | "ALL";
  enabled: boolean;
}

export interface AccessControl {
  enabled: boolean;
  mode: "blacklist" | "whitelist";
}

export interface BlockedDevice {
  mac: string;
  name: string;
}

export interface DeviceIsolation {
  enabled?: boolean;
  devices: { mac: string; name: string; online?: boolean; type?: string }[];
}

export interface VpnServerStatus {
  openVpnEnabled: boolean;
  pptpEnabled: boolean;
  openVpnClients: number;
  pptpClients: number;
}

export interface VpnClientStatus {
  enabled: boolean;
  servers: { id: string; name: string; protocol: string; active: boolean; status?: string }[];
  devices: { mac: string; name: string; enabled: boolean }[];
}

// ---------- Helpers ----------

const unsupportedCache = new Cache({ namespace: "unsupported-forms" });
const UNSUPPORTED_TTL = 24 * 60 * 60 * 1000;

/** Turns a failed request into undefined, except an expired session, which must reach withRouter to log in again. */
export function soft<T>(request: Promise<T>): Promise<T | undefined> {
  return request.catch((error) => {
    if (error instanceof RouterError && error.sessionExpired) throw error;
    return undefined;
  });
}

/**
 * Runs a request for a form not every firmware has. A form the router rejected is remembered for a day
 * and skipped, so later loads don't wait for a request that always fails.
 */
export async function optional<T>(form: string, request: () => Promise<T>): Promise<T | undefined> {
  // What one router lacks says nothing about another, so the memory is per router address.
  const name = `${routerAddress()}|${form}`;
  const skippedAt = Number(unsupportedCache.get(name) ?? 0);
  if (Date.now() - skippedAt < UNSUPPORTED_TTL) return undefined;
  try {
    return await request();
  } catch (error) {
    if (error instanceof RouterError && error.sessionExpired) throw error;
    if (error instanceof RouterError) unsupportedCache.set(name, String(Date.now()));
    return undefined;
  }
}

/** Some firmware answers table loads with a bare array, some with {"list": [...]}, and an empty table as {}. */
function asList(data: unknown, key: string, what: string): Json[] {
  if (Array.isArray(data)) return data as Json[];
  if (data && typeof data === "object") {
    const obj = data as Json;
    if (Object.keys(obj).length === 0) return [];
    for (const k of [key, "list", "data"]) {
      if (Array.isArray(obj[k])) return obj[k] as Json[];
    }
    throw new RouterError(`The router's ${what} list has an unexpected format.`);
  }
  if (data === undefined || data === null || data === "") return [];
  throw new RouterError(`The router's ${what} list has an unexpected format.`);
}

function safeList(data: unknown): Json[] {
  try {
    return asList(data, "list", "device");
  } catch {
    return [];
  }
}

function maxRules(client: RouterClient): number | undefined {
  return toNumber(client.lastOthers?.max_rules);
}

/** The router writes "--" for devices that didn't send a name. */
function cleanName(value: unknown): string {
  const name = str(value).trim();
  return name === "--" ? "" : name;
}

function str(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

function wireType(tag: unknown, mainNetwork = true): ConnectionType {
  const value = typeof tag === "string" ? tag : "";
  if (value === "wired") return { kind: "wired" };
  if (value === "mlo") return { kind: "main", band: "MLO" };
  if (value.startsWith("iot_2")) return { kind: "iot", band: "2.4 GHz" };
  if (value.startsWith("iot_5")) return { kind: "iot", band: "5 GHz" };
  if (value.startsWith("iot_6")) return { kind: "iot", band: "6 GHz" };
  const kind: NetworkKind = mainNetwork ? "main" : "guest";
  if (value.startsWith("2.4")) return { kind, band: "2.4 GHz" };
  if (value.startsWith("5")) return { kind, band: "5 GHz" };
  if (value.startsWith("6")) return { kind, band: "6 GHz" };
  return { kind: "unknown" };
}

// ---------- System ----------

export async function getFirmware(client: RouterClient): Promise<Firmware> {
  const data = await client.request<Json>("admin/firmware?form=upgrade", { operation: "read" });
  return {
    model: str(data?.model),
    hardwareVersion: str(data?.hardware_version),
    firmwareVersion: str(data?.firmware_version),
  };
}

export async function reboot(client: RouterClient): Promise<void> {
  await client.request("admin/system?form=reboot", { operation: "write" }, { ignoreResponse: true });
}

export async function getStatus(client: RouterClient): Promise<RouterStatus> {
  const data = await client.request<Json>("admin/status?form=all&operation=read", { operation: "read" });

  const status: RouterStatus = {
    wanConnectionType: str(data.wan_ipv4_conntype ?? data.conn_type) || undefined,
    wanMac: normalizeMac(data.wan_macaddr),
    wanIp: presentIp(data.wan_ipv4_ipaddr),
    wanGateway: presentIp(data.wan_ipv4_gateway),
    wanUptime: toNumber(data.wan_ipv4_uptime),
    wanIpv6Enabled: toBool(data.wan_ipv6_enable),
    wanIpv6: presentIp(data.wan_ipv6_ip6addr),
    lanMac: normalizeMac(data.lan_macaddr),
    lanIp: presentIp(data.lan_ipv4_ipaddr),
    lanDhcpEnabled: toBool(data.lan_ipv4_dhcp_enable),
    cpuUsage: toNumber(data.cpu_usage),
    memUsage: toNumber(data.mem_usage),
    wiredTotal: 0,
    wifiTotal: 0,
    guestTotal: 0,
    iotTotal: 0,
    devices: [],
    raw: data,
    wifiForms: WIFI_FORMS.filter((form) => data[`${form}_enable`] !== undefined).map((form) => ({
      form,
      enabled: toBool(data[`${form}_enable`]) ?? false,
    })),
  };

  const needsPerf = status.cpuUsage === undefined || status.memUsage === undefined;
  const [perf, smartRaw, statsRaw, wan, internet] = await Promise.all([
    needsPerf
      ? optional("perf", () => client.request<Json>("admin/status?form=perf&operation=read", { operation: "read" }))
      : undefined,
    // Per-device speed, traffic and online time. Routers without the game accelerator (Archer A6) report
    // the same speeds, in bytes per second, in QoS's device priority list.
    optional("smart_network", () =>
      client.request("admin/smart_network?form=game_accelerator", { operation: "loadDevice" }),
    ).then(
      (rows) =>
        rows ??
        optional("device_priority", () =>
          client.request("admin/smart_network?form=device_priority", { operation: "load" }),
        ),
    ),
    // Fails while Wi-Fi is off, so it's not remembered as unsupported.
    soft(client.request("admin/wireless?form=statistics", { operation: "load" })),
    data.wan_ipv4_conntype === "dhcp"
      ? optional("wan_ipv4_dynamic", () =>
          client.request<Json>("admin/network?form=wan_ipv4_dynamic&operation=read", { operation: "read" }),
        )
      : undefined,
    optional("internet", () => client.request<Json>("admin/status?form=internet", { operation: "read" })),
  ]);

  if (perf) {
    status.cpuUsage = toNumber(perf.cpu_usage);
    status.memUsage = toNumber(perf.mem_usage);
  }

  const devices = new Map<string, ConnectedDevice>();
  const add = (item: Json, connection: ConnectionType) => {
    const mac = normalizeMac(item.macaddr) ?? "00-00-00-00-00-00";
    devices.set(mac, {
      mac,
      ip: presentIp(item.ipaddr),
      hostname: cleanName(item.hostname),
      connection,
      active: true,
    });
  };
  const wired = asList(data.access_devices_wired, "list", "wired device");
  const host = asList(data.access_devices_wireless_host, "list", "Wi-Fi device");
  const guest = asList(data.access_devices_wireless_guest, "list", "guest device");
  wired.forEach((item) => add(item, wireType(item.wire_type)));
  host.forEach((item) => add(item, wireType(item.wire_type)));
  guest.forEach((item) => add(item, wireType(item.wire_type, false)));
  status.wiredTotal = wired.length;
  status.wifiTotal = host.length;
  status.guestTotal = guest.length;

  for (const item of smartRaw ? safeList(smartRaw) : []) {
    const mac = normalizeMac(item.mac);
    if (!mac) continue;
    const online = item.onlineTime ?? item.online_time;
    let device = devices.get(mac);
    if (!device && item.deviceTag === "offline") continue;
    if (!device) {
      // History-only rows keep onlineTime 0 after the device left.
      if (Number(online) === 0) continue;
      const connection = wireType(item.deviceTag, !item.isGuest);
      device = { mac, ip: presentIp(item.ip), hostname: cleanName(item.deviceName), connection, active: true };
      devices.set(mac, device);
      if (connection.kind === "iot") status.iotTotal++;
      else if (connection.kind === "guest") status.guestTotal++;
      else if (connection.kind === "main") status.wifiTotal++;
    }
    device.downSpeed = toNumber(item.downloadSpeed ?? item.downSpeed);
    device.upSpeed = toNumber(item.uploadSpeed ?? item.upSpeed);
    device.txRate = toNumber(item.txrate ?? item.txRate);
    device.rxRate = toNumber(item.rxrate ?? item.rxRate);
    device.onlineTime = toNumber(online);
    device.trafficUsage = toNumber(item.trafficUsage ?? item.trafficUsed);
    device.signal = toNumber(item.signal);
    if (Number(online) === 0) device.active = false;
  }

  for (const item of statsRaw ? safeList(statsRaw) : []) {
    const mac = normalizeMac(item.mac);
    if (!mac) continue;
    let device = devices.get(mac);
    if (!device && item.deviceTag === "offline") continue;
    if (!device) {
      const connection = wireType(item.type);
      // Randomized secondary radio links of MLO clients have no IP or name.
      if (connection.kind === "unknown" && isLocallyAdministered(mac)) continue;
      device = { mac, hostname: "", connection, active: true };
      devices.set(mac, device);
      status.wifiTotal++;
    }
    device.packetsSent = toNumber(item.txpkts);
    device.packetsReceived = toNumber(item.rxpkts);
  }

  if (wan) status.wanConnected = wan.conn_status === "connected";
  if (internet?.internet_status !== undefined) status.internetStatus = str(internet.internet_status);

  status.devices = [...devices.values()];
  return status;
}

export async function getIpv4Status(client: RouterClient): Promise<Ipv4Status> {
  const data = await client.request<Json>("admin/network?form=status_ipv4&operation=read", { operation: "read" });
  return {
    wanMac: normalizeMac(data.wan_macaddr),
    wanIp: presentIp(data.wan_ipv4_ipaddr),
    wanGateway: presentIp(data.wan_ipv4_gateway),
    wanNetmask: presentIp(data.wan_ipv4_netmask),
    wanConnectionType: str(data.wan_ipv4_conntype) || undefined,
    wanPrimaryDns: presentIp(data.wan_ipv4_pridns),
    wanSecondaryDns: presentIp(data.wan_ipv4_snddns),
    lanMac: normalizeMac(data.lan_macaddr),
    lanIp: presentIp(data.lan_ipv4_ipaddr),
    lanNetmask: presentIp(data.lan_ipv4_netmask),
    lanDhcpEnabled: toBool(data.lan_ipv4_dhcp_enable),
    remoteManagement: data.remote ? toBool(data.remote) : undefined,
  };
}

export async function getIpv6Status(client: RouterClient): Promise<Ipv6Status> {
  const data = await client.request<Json>("admin/network?form=status_ipv6&operation=read", { operation: "read" });
  const status: Ipv6Status = {
    enabled: toBool(data.wan_ipv6_enable),
    connectionType: str(data.wan_ipv6_conntype) || undefined,
    address: presentIp(data.wan_ipv6_ip6addr),
    gateway: presentIp(data.wan_ipv6_gateway),
    primaryDns: presentIp(data.wan_ipv6_pridns),
    secondaryDns: presentIp(data.wan_ipv6_snddns),
  };
  // Only on dynamic IPv6.
  const dynamic = await optional("wan_ipv6_dynamic", () =>
    client.request<Json>("admin/network?form=wan_ipv6_dynamic&operation=read", { operation: "read" }),
  );
  status.connectionStatus = str(dynamic?.conn_status) || undefined;
  status.sitePrefix = presentIp(dynamic?.prefix);
  return status;
}

export async function getPortStatus(client: RouterClient): Promise<PortStatus[]> {
  const data = await client.request<unknown>("admin/status?form=router", { operation: "read" });
  if (!data || (typeof data === "object" && !Array.isArray(data) && Object.keys(data).length === 0)) return [];
  const rows = (Array.isArray(data) ? data : [data]) as Json[];
  const fields = new Map<number, Json>();
  const entry = (port: number) => {
    if (!fields.has(port)) fields.set(port, {});
    return fields.get(port)!;
  };
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const name = str(row.name).toLowerCase();
    const named = /^(wan)(\d*)$/.exec(name) ?? /^(lan)(\d+)$/.exec(name);
    if (named) {
      const target = entry(Number(named[2] || 0));
      for (const key of ["status", "speed", "duplex"]) if (key in row) target[key] = row[key];
      continue;
    }
    for (const [key, value] of Object.entries(row)) {
      const flat = /^(wan|lan(\d+))_(status|speed|duplex)$/.exec(key);
      if (flat) entry(Number(flat[2] || 0))[flat[3]] = value;
    }
  }
  return [...fields.entries()]
    .sort(([a], [b]) => a - b)
    .map(([port, item]) => {
      const state = str(item.status).toLowerCase();
      let speed = toNumber(item.speed);
      if (!speed || speed <= 0) speed = undefined;
      const duplexText = str(item.duplex).toLowerCase();
      let duplex: PortStatus["duplex"] = duplexText === "full" || duplexText === "half" ? duplexText : undefined;
      let linkUp: boolean | undefined;
      if (state === "unconnected" || state === "unplugged") {
        linkUp = false;
        speed = undefined;
        duplex = undefined;
      } else if (speed !== undefined) {
        linkUp = true;
      } else if (state === "connected") linkUp = true;
      else if (state === "disconnected") linkUp = false;
      return { port, linkUp, speed, duplex };
    });
}

/** Renews (true) or releases (false) the WAN DHCP lease. Only for a WAN on Dynamic IP. */
export async function setWanDhcp(client: RouterClient, renew: boolean): Promise<void> {
  const op = renew ? "renew" : "release";
  await client.request(`admin/network?form=wan_ipv4_dynamic&operation=${op}`, { operation: op });
}

// ---------- Wi-Fi ----------

export async function getWifi(client: RouterClient, form: WifiForm): Promise<WifiNetwork> {
  const data = await client.request<Json>(`admin/wireless?form=${form}`, { operation: "read" });
  const get = (key: string) => data[`${form}_${key}`] ?? data[key];
  return {
    form,
    enabled: toBool(get("enable")) ?? false,
    ssid: str(get("ssid")),
    hidden: toBool(get("hidden")),
    encryption: str(get("encryption")) || undefined,
    password: str(get("psk_key")) || undefined,
    channel: toNumber(get("channel")),
    mode: str(get("hwmode")) || undefined,
    width: str(get("htmode")) || undefined,
    txPower: str(get("txpower")) || undefined,
    portalEnabled: toBool(get("portal_enable")),
  };
}

/** Reads every Wi-Fi network the router reported, in parallel; bands that can't be read are left out. */
export async function getWifiNetworks(client: RouterClient, forms: WifiForm[]): Promise<WifiNetwork[]> {
  const results = await Promise.all(forms.map((form) => optional(`wifi_${form}`, () => getWifi(client, form))));
  return results.filter((n): n is WifiNetwork => n !== undefined && (n.ssid !== "" || n.enabled));
}

const WIFI_WRITE_KEYS = [
  "enable",
  "ssid",
  "hidden",
  "encryption",
  "psk_version",
  "psk_cipher",
  "psk_key",
  "wpa_version",
  "wpa_cipher",
  "wpa_key",
  "server",
  "port",
  "hwmode",
  "htmode",
  "channel",
  "txpower",
  "wep_mode",
  "wep_select",
  "disabled",
];

export async function setWifi(client: RouterClient, form: WifiForm, changes: WifiChanges): Promise<void> {
  const path = `admin/wireless?form=${form}`;
  const current = await client.request<Json>(path, { operation: "read" });
  // Some firmware names the fields "wireless_2g_ssid", others plain "ssid" (Archer A6 1.3.x).
  const prefixed = current?.[`${form}_ssid`] !== undefined || current?.[`${form}_enable`] !== undefined;
  const key = (name: string) => (prefixed ? `${form}_${name}` : name);
  const params: Record<string, string> = {};
  if (!prefixed) {
    // Plain-named forms expect the whole form back, as the web interface sends it.
    for (const name of WIFI_WRITE_KEYS) {
      const value = current?.[name];
      if (value !== undefined && value !== null && typeof value !== "object") params[name] = String(value);
    }
  }
  let changed = false;
  if (changes.enabled !== undefined) {
    params[key("enable")] = changes.enabled ? "on" : "off";
    changed = true;
  }
  if (changes.ssid !== undefined) {
    params[key("ssid")] = changes.ssid;
    changed = true;
  }
  if (changes.hidden !== undefined) {
    params[key("hidden")] = changes.hidden ? "on" : "off";
    changed = true;
  }
  if (changes.password !== undefined) {
    params[key("psk_key")] = changes.password;
    changed = true;
  }
  if (!changed) throw new Error("Nothing to change.");
  params.operation = "write";
  await client.request(path, params);

  const stored = await getWifi(client, form);
  if (
    (changes.enabled !== undefined && stored.enabled !== changes.enabled) ||
    (changes.ssid !== undefined && stored.ssid !== changes.ssid) ||
    (changes.hidden !== undefined && stored.hidden !== undefined && stored.hidden !== changes.hidden) ||
    (changes.password !== undefined && stored.password !== undefined && stored.password !== changes.password)
  ) {
    throw new RouterError("The router accepted the Wi-Fi change but didn't save it.");
  }
}

// ---------- DHCP ----------

export async function getDhcpSettings(client: RouterClient): Promise<DhcpSettings> {
  const data = await client.request<Json>("admin/dhcps?form=setting", { operation: "read" });
  return {
    enabled: toBool(data.enable),
    startIp: str(data.ipaddr_start) || undefined,
    endIp: str(data.ipaddr_end) || undefined,
    leaseTime: str(data.leasetime) || undefined,
    gateway: presentIp(data.gateway),
    primaryDns: presentIp(data.pri_dns),
    secondaryDns: presentIp(data.snd_dns),
    domain: str(data.domain) || undefined,
    raw: data,
  };
}

export async function setDhcpServer(client: RouterClient, enabled: boolean): Promise<void> {
  const current = await getDhcpSettings(client);
  const params: Record<string, string> = { operation: "write", enable: enabled ? "on" : "off" };
  for (const key of ["leasetime", "pri_dns", "snd_dns", "gateway", "ipaddr_start", "ipaddr_end", "domain"]) {
    const value = current.raw[key];
    if (value !== undefined && value !== null && value !== "") params[key] = String(value);
  }
  await client.request("admin/dhcps?form=setting", params);
}

export async function getDhcpLeases(client: RouterClient): Promise<DhcpLease[]> {
  const data = await client.request("admin/dhcps?form=client", { operation: "load" });
  return asList(data, "dhcp_clients", "DHCP client").map((item) => ({
    mac: normalizeMac(item.macaddr) ?? str(item.macaddr),
    ip: str(item.ipaddr),
    name: cleanName(item.name),
    leaseTime: str(item.leasetime),
  }));
}

async function loadReservationRows(client: RouterClient) {
  client.lastOthers = undefined;
  const data = await client.request("admin/dhcps?form=reservation", { operation: "load" });
  return { rows: asList(data, "list", "address reservation"), max: maxRules(client) };
}

function reservationName(item: Json): string {
  return str(item.comment) || str(item.hostname);
}

function toReservation(item: Json): Reservation {
  return {
    mac: normalizeMac(item.mac) ?? str(item.mac),
    ip: str(item.ip).trim(),
    name: reservationName(item),
    enabled: toBool(item.enable) ?? false,
  };
}

export async function getReservations(client: RouterClient): Promise<{ list: Reservation[]; max?: number }> {
  const { rows, max } = await loadReservationRows(client);
  return { list: rows.map(toReservation), max };
}

function checkReservationConflicts(rows: Json[], mac: string, ip: string, ignoreMac?: string) {
  for (const row of rows) {
    if (ignoreMac && sameMac(row.mac, ignoreMac)) continue;
    if (sameMac(row.mac, mac)) throw new RouterError(`${mac} already has a reserved address.`);
    if (str(row.ip).trim() === ip) throw new RouterError(`${ip} is already reserved for ${str(row.mac)}.`);
  }
}

export async function addReservation(client: RouterClient, input: Omit<Reservation, "mac"> & { mac: string }) {
  const mac = normalizeMac(input.mac);
  if (!mac) throw new RouterError(`“${input.mac}” isn't a valid MAC address.`);
  if (!isIPv4(input.ip)) throw new RouterError(`“${input.ip}” isn't a valid IPv4 address.`);
  const ip = input.ip.trim();
  const { rows, max } = await loadReservationRows(client);
  if (max !== undefined && rows.length >= max)
    throw new RouterError(`The reservation table is full (${rows.length}/${max}).`);
  checkReservationConflicts(rows, mac, ip);

  const row = { mac, ip, comment: input.name, hostname: input.name, enable: input.enabled ? "on" : "off" };
  await client.request("admin/dhcps?form=reservation", { operation: "insert", new: JSON.stringify(row) });

  const after = await loadReservationRows(client);
  const stored = after.rows.find((r) => sameMac(r.mac, mac));
  if (!stored || str(stored.ip).trim() !== ip)
    throw new RouterError("The router accepted the reservation but didn't save it.");
}

export async function updateReservation(
  client: RouterClient,
  oldMac: string,
  changes: { mac?: string; ip?: string; name?: string; enabled?: boolean },
) {
  const { rows } = await loadReservationRows(client);
  const target = rows.find((r) => sameMac(r.mac, oldMac));
  if (!target) throw new RouterError(`No reservation for ${oldMac}.`);
  const newMac = changes.mac !== undefined ? normalizeMac(changes.mac) : normalizeMac(target.mac);
  if (!newMac) throw new RouterError(`“${changes.mac}” isn't a valid MAC address.`);
  if (changes.ip !== undefined && !isIPv4(changes.ip))
    throw new RouterError(`“${changes.ip}” isn't a valid IPv4 address.`);
  const newIp = changes.ip !== undefined ? changes.ip.trim() : str(target.ip).trim();
  checkReservationConflicts(rows, newMac, newIp, str(target.mac));

  const updated: Json = { ...target, mac: changes.mac !== undefined ? newMac : target.mac, ip: newIp };
  if (changes.name !== undefined) {
    updated.comment = changes.name;
    updated.hostname = changes.name;
  }
  if (changes.enabled !== undefined) updated.enable = changes.enabled ? "on" : "off";
  await client.request("admin/dhcps?form=reservation", {
    operation: "update",
    key: str(target.mac),
    new: JSON.stringify(updated),
    old: JSON.stringify(target),
  });

  const after = await loadReservationRows(client);
  const stored = after.rows.find((r) => sameMac(r.mac, newMac));
  if (
    !stored ||
    str(stored.ip).trim() !== newIp ||
    (changes.enabled !== undefined && toBool(stored.enable) !== changes.enabled) ||
    (changes.name !== undefined && reservationName(stored) !== changes.name)
  ) {
    throw new RouterError("The router accepted the change but didn't save it.");
  }
}

export async function deleteReservation(client: RouterClient, mac: string) {
  const { rows } = await loadReservationRows(client);
  const index = rows.findIndex((r) => sameMac(r.mac, mac));
  if (index < 0) throw new RouterError(`No reservation for ${mac}.`);
  await client.request("admin/dhcps?form=reservation", { operation: "remove", key: str(rows[index].mac), index });
  const after = await loadReservationRows(client);
  if (after.rows.some((r) => sameMac(r.mac, mac))) throw new RouterError("The router kept the reservation.");
}

// ---------- Port forwarding ----------

function toPortForward(item: Json): PortForward {
  const protocol = str(item.protocol).toUpperCase();
  return {
    name: str(item.name),
    ip: str(item.ipaddr),
    externalPort: str(item.external_port),
    internalPort: str(item.internal_port),
    protocol: protocol === "UDP" || protocol === "ALL" ? protocol : "TCP",
    enabled: toBool(item.enable) ?? false,
  };
}

async function loadPortForwardRows(client: RouterClient) {
  return asList(await client.request("admin/nat?form=vs", { operation: "load" }), "data", "port forwarding");
}

export async function getPortForwards(client: RouterClient): Promise<PortForward[]> {
  return (await loadPortForwardRows(client)).map(toPortForward);
}

function portForwardRow(input: Omit<PortForward, "enabled">) {
  const name = input.name.trim();
  if (!name) throw new RouterError("The rule needs a name.");
  if (!isIPv4(input.ip)) throw new RouterError(`“${input.ip}” isn't a valid IPv4 address.`);
  const external = normalizePort(input.externalPort, true);
  if (!external) throw new RouterError(`“${input.externalPort}” isn't a valid port or range.`);
  const internal = normalizePort(input.internalPort, false);
  if (!internal) throw new RouterError(`“${input.internalPort}” isn't a valid port.`);
  return { name, ipaddr: input.ip.trim(), external_port: external, internal_port: internal, protocol: input.protocol };
}

export async function addPortForward(client: RouterClient, input: PortForward) {
  const rows = await loadPortForwardRows(client);
  if (rows.some((r) => str(r.name) === input.name.trim()))
    throw new RouterError(`A rule named “${input.name}” already exists.`);
  const row: Json = { ...portForwardRow(input), enable: input.enabled ? "on" : "off" };
  await client.request("admin/nat?form=vs", { operation: "insert", new: JSON.stringify(row) });
  const after = await loadPortForwardRows(client);
  if (!after.some((r) => str(r.name) === row.name))
    throw new RouterError("The router accepted the rule but didn't save it.");
}

export async function updatePortForward(client: RouterClient, name: string, changes: Partial<PortForward>) {
  const rows = await loadPortForwardRows(client);
  const target = rows.find((r) => str(r.name) === name);
  if (!target) throw new RouterError(`No rule named “${name}”.`);
  const current = toPortForward(target);
  const merged = portForwardRow({ ...current, ...changes });
  const updated: Json = { ...target, ...merged, enable: (changes.enabled ?? current.enabled) ? "on" : "off" };
  await client.request("admin/nat?form=vs", {
    operation: "update",
    key: name,
    new: JSON.stringify(updated),
    old: JSON.stringify(target),
  });
}

export async function deletePortForward(client: RouterClient, name: string) {
  const rows = await loadPortForwardRows(client);
  const index = rows.findIndex((r) => str(r.name) === name);
  if (index < 0) throw new RouterError(`No rule named “${name}”.`);
  await client.request("admin/nat?form=vs", { operation: "remove", key: name, index });
  const after = await loadPortForwardRows(client);
  if (after.some((r) => str(r.name) === name)) throw new RouterError("The router kept the rule.");
}

// ---------- Access control & security ----------

export async function getAccessControl(client: RouterClient): Promise<AccessControl> {
  const enable = await client.request<Json>("admin/access_control?form=enable", { operation: "read" });
  const mode = await client.request<Json>("admin/access_control?form=mode", { operation: "read" });
  return { enabled: enable?.enable === "on", mode: mode?.access_mode === "white" ? "whitelist" : "blacklist" };
}

export async function setAccessControl(client: RouterClient, changes: Partial<AccessControl>) {
  // Turn on before switching mode, turn off after, as the web interface does.
  if (changes.enabled === true)
    await client.request("admin/access_control?form=enable", { operation: "write", enable: "on" });
  if (changes.mode) {
    await client.request("admin/access_control?form=mode", {
      operation: "write",
      access_mode: changes.mode === "whitelist" ? "white" : "black",
    });
  }
  if (changes.enabled === false)
    await client.request("admin/access_control?form=enable", { operation: "write", enable: "off" });
}

async function loadBlockedRows(client: RouterClient) {
  client.lastOthers = undefined;
  const data = await client.request("admin/access_control?form=black_list", { operation: "load" });
  return { rows: asList(data, "list", "blocked device"), max: maxRules(client) };
}

export async function getBlockedDevices(client: RouterClient): Promise<BlockedDevice[]> {
  const { rows } = await loadBlockedRows(client);
  return rows
    .map((item) => ({ mac: normalizeMac(item.mac) ?? "", name: str(item.name) }))
    .filter((device) => !isEmptyMac(device.mac));
}

export async function blockDevice(client: RouterClient, macInput: string, name: string) {
  const mac = normalizeMac(macInput);
  if (!mac) throw new RouterError(`“${macInput}” isn't a valid MAC address.`);
  const { rows, max } = await loadBlockedRows(client);
  if (rows.some((r) => sameMac(r.mac, mac))) return;
  if (max !== undefined && rows.length >= max)
    throw new RouterError(`The blocked list is full (${rows.length}/${max}).`);
  await client.request("admin/access_control?form=black_list", {
    operation: "insert",
    new: JSON.stringify({ name: (name || mac).slice(0, 64), mac }),
    index: 0,
  });
  const after = await loadBlockedRows(client);
  if (!after.rows.some((r) => sameMac(r.mac, mac)))
    throw new RouterError("The router accepted the block but didn't save it.");
}

export async function unblockDevice(client: RouterClient, macInput: string) {
  const mac = normalizeMac(macInput);
  if (!mac) throw new RouterError(`“${macInput}” isn't a valid MAC address.`);
  const { rows } = await loadBlockedRows(client);
  const index = rows.findIndex((r) => sameMac(r.mac, mac));
  if (index < 0) return;
  await client.request("admin/access_control?form=black_list", {
    operation: "remove",
    key: str(rows[index].mac),
    index,
  });
  const after = await loadBlockedRows(client);
  if (after.rows.some((r) => sameMac(r.mac, mac))) throw new RouterError("The router kept the device blocked.");
}

async function requestForm(client: RouterClient, path: string, operation: string, params: Record<string, string> = {}) {
  const data = await client.request<unknown>(path, { operation, ...params }, { ignoreErrors: true });
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const code = (data as Json).errorcode;
    if (code !== undefined && code !== 0 && code !== "0")
      throw new RouterError(`The router answered “${String(code)}”.`);
  }
  return data;
}

export async function getDeviceIsolation(client: RouterClient): Promise<DeviceIsolation> {
  const enable = ((await requestForm(client, "admin/iot_security?form=enable", "read")) ?? {}) as Json;
  const rows = asList(
    await requestForm(client, "admin/iot_security?form=isolated_list", "load"),
    "list",
    "isolated device",
  );
  return {
    enabled: toBool(enable.enable),
    devices: rows
      .filter((item) => !isEmptyMac(normalizeMac(item.mac)))
      .map((item) => ({
        mac: normalizeMac(item.mac)!,
        name: str(item.name),
        online: toBool(item.online),
        type: str(item.device_type) || undefined,
      })),
  };
}

export async function setDeviceIsolation(client: RouterClient, enabled: boolean) {
  await requestForm(client, "admin/iot_security?form=enable", "write", { enable: enabled ? "true" : "false" });
  const stored = ((await requestForm(client, "admin/iot_security?form=enable", "read")) ?? {}) as Json;
  if (toBool(stored.enable) !== enabled) throw new RouterError("The router accepted the change but didn't save it.");
}

// ---------- VPN ----------

export async function getVpnServerStatus(client: RouterClient): Promise<VpnServerStatus> {
  const openvpn = await client.request<Json>("admin/openvpn?form=config", { operation: "read" });
  const pptp = await client.request<Json>("admin/pptpd?form=config", { operation: "read" });
  const openClients = await client.request<unknown>("admin/vpnconn?form=config", {
    operation: "list",
    vpntype: "openvpn",
  });
  const pptpClients = await client.request<unknown>("admin/vpnconn?form=config", {
    operation: "list",
    vpntype: "pptp",
  });
  return {
    openVpnEnabled: openvpn?.enabled === "on",
    pptpEnabled: pptp?.enabled === "on",
    openVpnClients: Array.isArray(openClients) ? openClients.length : 0,
    pptpClients: Array.isArray(pptpClients) ? pptpClients.length : 0,
  };
}

export async function setVpnServer(client: RouterClient, type: "openvpn" | "pptp", enabled: boolean) {
  const path = type === "openvpn" ? "admin/openvpn?form=config" : "admin/pptpd?form=config";
  const current = await client.request<Json>(path, { operation: "read" });
  const params: Record<string, string> = { operation: "write" };
  for (const [key, value] of Object.entries(current ?? {})) {
    if (value !== undefined && value !== null && typeof value !== "object") params[key] = String(value);
  }
  params.enabled = enabled ? "on" : "off";
  params.operation = "write";
  await client.request(path, params);
}

export async function getVpnClientStatus(client: RouterClient): Promise<VpnClientStatus> {
  const enable = await client.request<Json>("admin/vpn?form=enable", { operation: "read" });
  const servers = asList(await client.request("admin/vpn?form=server", { operation: "load" }), "list", "VPN server");
  const devices = asList(
    await client.request("admin/vpn?form=vpn_user_list", { operation: "load" }),
    "list",
    "VPN device",
  );
  return {
    enabled: enable?.enable === "on",
    servers: servers.map((item) => ({
      id: str(item.key),
      name: str(item.des),
      protocol: str(item.type),
      active: item.enable === "on",
      status: str(item.status) || undefined,
    })),
    devices: devices.map((item) => ({
      mac: normalizeMac(item.mac) ?? str(item.mac),
      name: str(item.name),
      enabled: item.access === "on",
    })),
  };
}

export async function setVpnClient(client: RouterClient, enabled: boolean) {
  await client.request("admin/vpn?form=enable", { operation: "write", enable: enabled ? "on" : "off" });
}

export async function setVpnClientServer(client: RouterClient, id: string, enabled: boolean) {
  const rows = asList(await client.request("admin/vpn?form=server", { operation: "load" }), "list", "VPN server");
  const target = rows.find((r) => str(r.key) === id);
  if (!target) throw new RouterError("That VPN server is no longer on the router.");
  const desired = enabled ? "on" : "off";
  if (target.enable === desired) return;
  await client.request("admin/vpn?form=server", {
    operation: "update",
    key: str(target.key),
    new: JSON.stringify({ ...target, enable: desired }),
    old: JSON.stringify(target),
  });
}

export async function setVpnClientDevice(client: RouterClient, mac: string, enabled: boolean) {
  const rows = asList(
    await client.request("admin/vpn?form=vpn_user_list", { operation: "load" }),
    "list",
    "VPN device",
  );
  const target = rows.find((r) => sameMac(r.mac, mac));
  if (!target) throw new RouterError("That device is no longer in the VPN list.");
  await client.request("admin/vpn?form=vpn_user_list", {
    operation: "update",
    key: str(target.mac),
    new: JSON.stringify({ ...target, access: enabled ? "on" : "off" }),
    old: JSON.stringify(target),
  });
}

// ---------- Generic settings forms ----------

export type FormValues = Record<string, unknown>;

/** Reads a settings form; undefined when this router doesn't have it. */
/**
 * Some firmware prefixes a form's keys with its name (`wireless_2g_ssid` in `form=wireless_2g`). The settings
 * pages use the plain names; this is the prefix to add back when writing, or "" when there is none.
 */
function keyPrefix(form: string, values: FormValues | undefined): string {
  const name = /form=([\w-]+)/.exec(form)?.[1];
  if (!name || !values) return "";
  const keys = Object.keys(values);
  const prefixed = keys.filter((k) => k.startsWith(`${name}_`)).length;
  return keys.length > 0 && prefixed * 2 > keys.length ? `${name}_` : "";
}

export async function readForm(client: RouterClient, form: string): Promise<FormValues | undefined> {
  const data = await optional(form, () => client.request<unknown>(form, { operation: "read" }));
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const prefix = keyPrefix(form, data as FormValues);
  return prefix
    ? Object.fromEntries(
        Object.entries(data as FormValues).map(([k, v]) => [k.startsWith(prefix) ? k.slice(prefix.length) : k, v]),
      )
    : (data as FormValues);
}

/** Loads a table form; undefined when this router doesn't have it. */
export async function readTable(
  client: RouterClient,
  form: string,
  operation: "load" | "read",
): Promise<FormValues[] | undefined> {
  const data = await optional(`${form}#${operation}`, () => client.request<unknown>(form, { operation }));
  if (data === undefined) return undefined;
  return safeList(data);
}

/** Reads a router list of {name, value} choices, like the time zones. */
export async function readOptions(client: RouterClient, form: string): Promise<{ value: string; title: string }[]> {
  const rows = (await readTable(client, form, "read")) ?? [];
  return rows.map((row) => ({ value: str(row.value), title: str(row.name) })).filter((o) => o.value);
}

/**
 * Saves one value of a settings form. The router expects the whole form back, so the current values of
 * `keys` are sent along with the change; the form is read again afterwards to make sure it was stored.
 */
/** Saves several values of one settings form at once (e.g. a bandwidth and its unit), then checks they were stored. */
/**
 * Saves several values of one settings form at once (e.g. a bandwidth and its unit), then checks they were
 * stored. `keys` are the form's other values to send back unchanged; "all" sends every value the form has.
 */
export async function writeFormValues(
  client: RouterClient,
  form: string,
  keys: string[] | "all",
  changes: Record<string, string>,
  { verify = true }: { verify?: boolean } = {},
) {
  const current = await client.request<FormValues>(form, { operation: "read" });
  const prefix = keyPrefix(form, current);
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(current ?? {})) {
    const plain = prefix && k.startsWith(prefix) ? k.slice(prefix.length) : k;
    if (keys !== "all" && !keys.includes(plain)) continue;
    if (v !== undefined && v !== null && typeof v !== "object") params[k] = String(v);
  }
  for (const [k, v] of Object.entries(changes)) params[`${prefix}${k}`] = v;
  params.operation = "write";
  await client.request(form, params);
  // Changes that restart the router can't be read back now; the caller waits for the restart instead.
  if (!verify) return;
  const stored = await client.request<FormValues>(form, { operation: "read" });
  for (const [key, value] of Object.entries(changes)) {
    if (`${prefix}${key}` in (stored ?? {}) && str(stored?.[`${prefix}${key}`]) !== value)
      throw new RouterError("The router accepted the change but didn't save it.");
  }
}

// ---------- Generic lists ----------

/** Adds a row to a router list, then checks the list grew. */
export async function tableInsert(client: RouterClient, form: string, operation: "load" | "read", row: Json) {
  const before = (await readTable(client, form, operation)) ?? [];
  await client.request(form, {
    operation: "insert",
    key: "add",
    index: before.length,
    old: "add",
    new: JSON.stringify(row),
  });
  const after = (await readTable(client, form, operation)) ?? [];
  if (after.length <= before.length) throw new RouterError("The router accepted the new entry but didn't save it.");
}

/** Finds a row again after reloading the list: by its id field, or by its whole content when there's none. */
function findRow(rows: FormValues[], original: FormValues, keyField: string): number {
  const id = original[keyField];
  if (id !== undefined && id !== null && id !== "") return rows.findIndex((row) => str(row[keyField]) === str(id));
  return rows.findIndex((row) => JSON.stringify(row) === JSON.stringify(original));
}

/** Changes one row of a router list, found again by its id, so a list changed meanwhile can't hit another row. */
export async function tableUpdate(
  client: RouterClient,
  form: string,
  operation: "load" | "read",
  original: FormValues,
  keyField: string,
  changes: Json,
) {
  const rows = (await readTable(client, form, operation)) ?? [];
  const index = findRow(rows, original, keyField);
  if (index < 0) throw new RouterError("That entry is gone. Refresh and try again.");
  const old = rows[index];
  await client.request(form, {
    operation: "update",
    key: str(old[keyField] ?? old.key ?? index),
    index,
    old: JSON.stringify(old),
    new: JSON.stringify({ ...old, ...changes }),
  });
}

export async function tableRemove(
  client: RouterClient,
  form: string,
  operation: "load" | "read",
  original: FormValues,
  keyField: string,
) {
  const rows = (await readTable(client, form, operation)) ?? [];
  const index = findRow(rows, original, keyField);
  if (index < 0) throw new RouterError("That entry is gone. Refresh and try again.");
  const old = rows[index];
  await client.request(form, { operation: "remove", key: str(old[keyField] ?? old.key ?? index), index });
  const after = (await readTable(client, form, operation)) ?? [];
  if (after.length >= rows.length) throw new RouterError("The router kept the entry.");
}

/** Empties a router list, like the system log: the web interface deletes every row by its key at once. */
export async function tableClear(client: RouterClient, form: string, operation: "load" | "read", keyField: string) {
  const rows = (await readTable(client, form, operation)) ?? [];
  if (rows.length === 0) return;
  await client.request(form, {
    operation: "remove",
    key: rows.map((row, i) => str(row[keyField] ?? row.key ?? i)),
    index: rows.map((_, i) => i),
  });
}

// ---------- Actions ----------

/** Runs a one-off router action (generate a PIN, check for firmware, link a mesh device) and returns its answer. */
export async function runAction(
  client: RouterClient,
  form: string,
  params: Record<string, string>,
  options: { ignoreResponse?: boolean } = {},
): Promise<FormValues | undefined> {
  const data = await client.request<unknown>(form, params, { ignoreResponse: options.ignoreResponse });
  return data && typeof data === "object" && !Array.isArray(data) ? (data as FormValues) : undefined;
}

/** Changes the router's admin password. The router sends its own key for encrypting the passwords. */
export async function changeAdminPassword(client: RouterClient, oldPassword: string, newPassword: string) {
  const form = "admin/administration?form=account";
  const current = await client.request<Json>(form, { operation: "read" });
  const key = current?.new_pwd;
  if (!Array.isArray(key) || key.length < 2) throw new RouterError("The router didn't send its password key.");
  const encrypt = (value: string) => rsaEncrypt(value, String(key[0]), String(key[1]));
  await client.request(form, {
    operation: "write",
    old_acc: str(current.old_acc) || "admin",
    old_pwd: encrypt(oldPassword),
    new_acc: str(current.new_acc) || "admin",
    new_pwd: encrypt(newPassword),
    cfm_pwd: encrypt(newPassword),
  });
}

/** One step of a ping or traceroute run from the router. */
export async function diagnosticStep(client: RouterClient, params: Record<string, string>) {
  const data = await client.request<Json>("admin/diag?form=diag", params);
  return { finished: Number(data?.finish) === 1, result: str(data?.result) };
}
