/** Color of a reading. See the color rules in docs/claims.md. */
export type Tone = "green" | "orange" | "red" | "blue" | "grey";

/** Readings whose tone the live view debounces. */
export type StableKey =
  | "rssi"
  | "noise"
  | "snr"
  | "linkRate"
  | "routerPing"
  | "routerJitter"
  | "routerLoss"
  | "internetPing"
  | "internetJitter"
  | "internetLoss"
  | "dns";

/** What the Swift helper's `wifiSnapshot` returns. */
export interface WiFiSnapshot {
  interfaceName: string | null;
  powerOn: boolean;
  associated: boolean;
  rssi: number | null;
  noise: number | null;
  txRate: number | null;
  /** Transmit power in mW (CoreWLAN), when the Mac reports it. */
  txPower?: number | null;
  channel: number | null;
  band: "2.4" | "5" | "6" | null;
  channelWidth: number | null;
  phyMode: string | null;
  security: string | null;
  countryCode: string | null;
  ssid: string | null;
  bssid: string | null;
  expensive: boolean;
  constrained: boolean;
}

export interface NearbyNetwork {
  ssid: string | null;
  bssid: string | null;
  rssi: number;
  noise: number;
  channel: number;
  band: "2.4" | "5" | "6" | null;
  channelWidth: number | null;
}

export type LocationAuthorization = "authorized" | "denied" | "restricted" | "notDetermined";

/** What the helper app's `wifiNames` returns. */
export interface NamesResult {
  authorization: LocationAuthorization;
  ssid: string | null;
  bssid: string | null;
  networks?: NearbyNetwork[] | null;
}

export interface PingStats {
  target: string;
  sent: number;
  received: number;
  /** 0-100 */
  lossPct: number;
  min: number | null;
  avg: number | null;
  max: number | null;
  /** Mean absolute difference between consecutive round trips, in ms. */
  jitter: number | null;
  rtts: number[];
}

export interface DefaultRoute {
  gateway: string | null;
  /** Interface of the default route (a VPN tunnel such as utun3 when one carries all traffic). */
  interface: string | null;
  /** The physical port that carries the traffic (en0, en7); under a tunnel, the one beneath it. */
  physical?: string | null;
}

export interface DnsServerInfo {
  /** e.g. "Router assigned", "Tailscale", "Cloudflare". */
  label: string;
  server: string | null;
}

export interface DnsReading {
  source: DnsServerInfo;
  /** Lookup time of a random name through the system resolver, in ms. Null when it failed. */
  lookupMs: number | null;
  failed: boolean;
  /** True when the system resolver and 8.8.8.8 return the same addresses for a stable name. */
  consistent: boolean | null;
  systemAnswer: string[];
  publicAnswer: string[];
  /** A lookup the resolver has cached (a second query for the same name), in ms. */
  cachedMs?: number | null;
  /** Uncached lookup time of other resolvers, to compare before switching. */
  compare?: { label: string; server: string; ms: number | null }[];
}

export interface AppConnections {
  app: string;
  count: number;
  /** The processes behind the count (to find their app bundle); left out once resolved. */
  pids?: number[];
}

export interface ConnectionsReading {
  total: number;
  halfClosed: number;
  established: number;
  byState: Record<string, number>;
  topApps: AppConnections[];
}

export interface MtuReading {
  /** True when a 1472-byte packet (1500 MTU) passes with "don't fragment". */
  passes: boolean;
  /** Largest working packet size on the wire (payload + 28), or null when nothing passed. */
  largest: number | null;
  /** MTU a router reported in a "frag needed" answer. */
  reported: number | null;
  /** pass, reported (router told the size), local-limit (this Mac's interface), black-hole, unknown. */
  state: "pass" | "reported" | "local-limit" | "black-hole" | "unknown";
}

export interface PublicIpReading {
  ip: string | null;
  provider: string | null;
  asn: string | null;
  country: string | null;
}

export interface TailscaleInfo {
  running: boolean;
  exitNode: boolean;
  exitNodeName: string | null;
  /** True when the exit node (or, without one, any active peer) goes through a DERP relay. */
  relayed: boolean | null;
}

export interface VpnReading {
  active: boolean;
  /** "Tailscale", "WireGuard", or the VPN service's name. */
  name: string | null;
  /** True when the VPN carries the default route (all traffic), not only its own network. */
  fullTunnel: boolean;
  tailscale: TailscaleInfo | null;
}

export interface CaptiveReading {
  checked: boolean;
  portal: boolean;
  /** Where the portal redirected to, when known. */
  loginUrl: string | null;
}

export type BufferbloatGrade = "A+" | "A" | "B" | "C" | "D" | "F";

export interface SpeedResult {
  at: number;
  provider: "networkquality";
  downloadMbps: number | null;
  uploadMbps: number | null;
  idleMs: number | null;
  loadedMs: number | null;
  rpm: number | null;
  /** networkQuality's own label for the responsiveness: "Low", "Medium" or "High". */
  rpmLabel?: string | null;
  grade: BufferbloatGrade | null;
  networkKey: string | null;
  networkName: string | null;
  interfaceName: string | null;
}

/** Everything one refresh measured. Slow parts are carried over from the previous refresh. */
export interface Readings {
  at: number;
  wifi: WiFiSnapshot | null;
  /** The Wi-Fi hardware port (e.g. "en0"), known even when the Wi-Fi readings failed. */
  wifiPort?: string | null;
  names: NamesResult | null;
  route: DefaultRoute;
  gatewayMac: string | null;
  router: PingStats | null;
  internet: PingStats | null;
  dns: DnsReading | null;
  connections: ConnectionsReading | null;
  mtu: MtuReading | null;
  publicIp: PublicIpReading | null;
  vpn: VpnReading | null;
  captive: CaptiveReading | null;
  /** Networks on the same channel as ours, from the last scan. */
  networksOnChannel: number | null;
  lastSpeedTest: SpeedResult | null;
  /** The salted network key, kept when the readings are cached without the router's hardware address. */
  cachedKey?: string | null;
  /**
   * Debounced tones from the live view (calm.ts): a tone changes only after the new one held for 3 samples.
   * "info" = no color. Absent in single measurements (menu bar, AI tool), where the measured tone counts.
   */
  stable?: Partial<Record<StableKey, Tone | "info">>;
  /** The other internet ping target (8.8.8.8 next to 1.1.1.1): `internet` holds the better of the two. */
  internetOther?: PingStats | null;
  /**
   * IPv6: whether a request over IPv6 got through (checked once a minute), and the public IPv6 address that
   * request came from (shown only in Addresses; never cached, never sent to AI).
   */
  ipv6?: Ipv6Reading | null;
  /** This Mac's traffic on the port that carries it, from `netstat -ib` counters. */
  traffic?: TrafficReading | null;
  /** What the live view counted this session: access point changes (roams). */
  session?: { roams: number; lastRoamAt: number | null } | null;
  /** Errors per collector, for the report. */
  errors: Record<string, string>;
}

export interface TrafficReading {
  iface: string;
  inBytes: number;
  outBytes: number;
  at: number;
  /** Megabits per second since the previous reading, or null for the first one (or a counter reset). */
  inMbps: number | null;
  outMbps: number | null;
}

export interface Ipv6Reading {
  works: boolean;
  /** This Mac's public IPv6 address as Cloudflare saw it, when the request got through. */
  ip?: string | null;
}

/**
 * This Mac's own addresses, read when you select Addresses (and on refresh), never every 2 s. Kept out of
 * `Readings` on purpose: nothing here reaches the report, the AI tools or Raycast's cache.
 */
export interface AddressReading {
  at: number;
  /** The port the addresses were read from (en0, en7). */
  port: string | null;
  localIpv4: string | null;
  localIpv6: string | null;
  /** The port's hardware (MAC) address in use. */
  mac: string | null;
  /** The Bonjour name without ".local" (`scutil --get LocalHostName`). */
  localHostName: string | null;
  computerName: string | null;
  /** The DNS servers in use (the default resolver's, in order). */
  dnsServers: string[];
  /** This Mac's Tailscale addresses while Tailscale runs. */
  tailscale: { ipv4: string | null; ipv6: string | null } | null;
}
