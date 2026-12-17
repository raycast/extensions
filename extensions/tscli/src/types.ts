/**
 * Domain models for the tscli adapter.
 *
 * Raw `tscli ... -o json` payloads are normalized here (see normalizeDevice/...).
 * Field shapes are verified against a real tailnet (CLAUDE.md Ground truth;
 * COMPARISON.md §4 tracking triggers). Normalization is defensive: lowerCamelCase
 * API fields with fallbacks.
 */

export interface DeviceUserIdentity {
  id?: string;
  loginName?: string;
  displayName?: string;
  profileImageURL?: string;
}

export interface Device {
  /** tscli device id (prefer nodeId "node-..." form when available) */
  id: string;
  /** Human name (Name field, e.g. "mac-mini") */
  name: string;
  hostname: string;
  /** All Tailscale addresses */
  ips: string[];
  ipv4?: string;
  ipv6?: string;
  os?: string;
  /** Owner login email, best-effort */
  user?: string;
  identity?: DeviceUserIdentity;
  tags: string[];
  /** Tailnet access-control approval (API `authorized`; FR-B6 N2 authorize) */
  authorized?: boolean;
  /** API-side online signal (Connected / Online), minute-level freshness */
  online: boolean;
  lastSeen?: string;
  advertisesExitNode: boolean;
  /** Device is currently *using* an exit node (API ExitNode flag) */
  isExitNodeUser?: boolean;
  advertisedRoutes?: string[];
  enabledRoutes?: string[];
  keyExpiry?: string;
  connectedToControl?: boolean;
  keyExpiryDisabled?: boolean;
  clientConnectivity?: Record<string, unknown>;
  /** untouched tscli record, for rich detail views (posture/routes/ssh/etc.) */
  raw?: any;
}

export interface ServiceHost {
  nodeId?: string;
  addresses: string[];
  ports: number[];
  /** tailscale:web:* attributes */
  webHostname?: string;
  webPort?: number;
  webTls?: boolean;
  /** non-web service type marker if present */
  type?: string;
}

export interface Service {
  id: string;
  resourceName: string;
  displayName?: string;
  description?: string;
  visibility?: string;
  hosts: ServiceHost[];
}

export interface TailnetProfile {
  name: string;
  tailnet?: string;
  active?: boolean;
  /** verified shape (tscli 0.12.0 `config profiles list -o json`): "oauth" | "apikey" */
  authType?: string;
}

export interface Tailnet {
  name?: string;
  id?: string;
  displayName?: string;
  orgId?: string;
  createdAt?: string;
  [k: string]: unknown;
}

/** `get contacts` slot (N9 contacts-view). Verified: flat lowerCamelCase
 * {email, needsVerification}; empty/absent email = role unset. */
export interface ContactInfo {
  email?: string;
  needsVerification?: boolean;
}

export interface TailnetContacts {
  account?: ContactInfo;
  security?: ContactInfo;
  support?: ContactInfo;
}

/** Tailnet user (`list users` / `get user`). Verified: list item and single-get
 * return the identical lowerCamelCase field set. */
export interface User {
  id: string;
  loginName?: string;
  displayName?: string;
  role?: string;
  status?: string;
  type?: string;
  deviceCount?: number;
  currentlyConnected?: boolean;
  lastSeen?: string;
  created?: string;
  profilePicUrl?: string;
  tailnetId?: string;
}

export function normalizeUser(raw: any): User {
  return {
    id: pick<string>(raw, "id", "ID") ?? "",
    loginName: pick<string>(raw, "loginName", "LoginName"),
    displayName: pick<string>(raw, "displayName", "DisplayName"),
    role: pick<string>(raw, "role", "Role"),
    status: pick<string>(raw, "status", "Status"),
    type: pick<string>(raw, "type", "Type"),
    deviceCount: pick<number>(raw, "deviceCount", "DeviceCount"),
    currentlyConnected: pick<boolean>(raw, "currentlyConnected", "CurrentlyConnected"),
    lastSeen: pick<string>(raw, "lastSeen", "LastSeen"),
    created: pick<string>(raw, "created", "Created"),
    profilePicUrl: pick<string>(raw, "profilePicUrl", "ProfilePicUrl"),
    tailnetId: pick<string>(raw, "tailnetId", "TailnetId"),
  };
}

/** Open API record for webhook / OAuth-app / device-invite items. Their item
 * shapes are UNVERIFIED (the dev tailnet has none), so this stays an open record:
 * extract `id` best-effort and preserve every raw field for honest KV rendering
 * (NFR-3 — no guessed semantics presented as truth). */
export interface ApiRecord {
  id?: string;
  [k: string]: unknown;
}

export function normalizeRecord(raw: any): ApiRecord {
  return { ...(raw ?? {}), id: pick<string>(raw, "id", "ID") };
}

/** tscli auth-key record (defensive; verified list output is `null` when empty). */
export interface AccessKey {
  id: string;
  keyPrefix?: string;
  description?: string;
  created?: string;
  expires?: string;
  lastUsed?: string;
  /** capabilities.device (authkey) markers, best-effort */
  ephemeral?: boolean;
  preauthorized?: boolean;
  reusable?: boolean;
  tags?: string[];
  mode?: string; // authkey | oauthclient | federated when tscli surfaces it
}

export function normalizeKey(raw: any): AccessKey {
  const caps = pick<Record<string, unknown>>(raw, "capabilities", "Capabilities") ?? {};
  const dev = pick<Record<string, unknown>>(caps, "devices", "Devices") ?? {};
  const create = pick<Record<string, unknown>>(dev, "create", "Create") ?? {};
  return {
    id: pick<string>(raw, "id", "ID") ?? "",
    keyPrefix: pick<string>(raw, "keyPrefix", "KeyPrefix", "key", "Key"),
    description: pick<string>(raw, "description", "Description"),
    created: pick<string>(raw, "created", "Created"),
    expires: pick<string>(raw, "expiresAt", "expires", "Expires", "ExpiresAt"),
    lastUsed: pick<string>(raw, "lastUsed", "LastUsed"),
    ephemeral: pick<boolean>(create, "ephemeral", "Ephemeral"),
    preauthorized: pick<boolean>(create, "preAuthorized", "preauthorized", "PreAuthorized"),
    reusable: pick<boolean>(create, "reusable", "Reusable"),
    tags: asStringArray(pick(create, "tags", "Tags")),
    mode: pick<string>(raw, "mode", "Mode", "type", "Type"),
  };
}

export interface DeviceRoute {
  prefix: string;
  enabled: boolean;
}

export function normalizeRoutes(advertised?: string[], enabled?: string[]): DeviceRoute[] {
  const set = new Set([...(advertised ?? []), ...(enabled ?? [])]);
  return [...set].map((prefix) => ({ prefix, enabled: (enabled ?? []).includes(prefix) })).sort((a, b) => a.prefix.localeCompare(b.prefix));
}

export interface DnsConfiguration {
  magicDNSEnabled?: boolean;
  magicDNSRoot?: string; // e.g. "example-xxx.ts.net"
  nameservers: string[];
  searchPaths: string[];
  splitDNS: Record<string, string[]>;
}

// ---------------------------------------------------------------------------
// Normalizers (defensive against field casing / presence until verified)
// ---------------------------------------------------------------------------

export function pick<T = unknown>(obj: Record<string, unknown> | undefined | null, ...keys: string[]): T | undefined {
  if (!obj) return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k] as T;
  }
  return undefined;
}

function asStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  if (typeof v === "string" && v.length > 0) return [v];
  return [];
}

export function normalizeDevice(raw: any): Device {
  const ips = asStringArray(pick(raw, "Addresses", "addresses", "TailscaleIPs", "tailscaleIPs", "Ip", "ip"));
  const tags = asStringArray(pick(raw, "Tags", "tags"));
  const identityRaw = pick<Record<string, unknown>>(raw, "Identity", "identity");
  const identity: DeviceUserIdentity | undefined = identityRaw
    ? {
        id: pick<string>(identityRaw, "ID", "id") ?? pick<string>(identityRaw, "UserID", "userId"),
        loginName: pick<string>(identityRaw, "LoginName", "loginName"),
        displayName: pick<string>(identityRaw, "DisplayName", "displayName"),
        profileImageURL: pick<string>(identityRaw, "ProfileImageURL", "profileImageURL"),
      }
    : undefined;
  // Verified (tscli 0.12.0, real tailnet): lowerCamelCase fields; the online
  // signal exposed by tscli is `connectedToControl` (API-connected bool).
  const online =
    pick<boolean>(raw, "connectedToControl", "ConnectedToControl") ??
    pick<boolean>(raw, "Connected", "connected") ??
    pick<boolean>(raw, "Online", "online") ??
    false;
  const user =
    identity?.loginName ??
    pick<string>(raw, "User", "user") ??
    pick<string>(raw, "Owner", "owner") ??
    pick<string>(raw, "UserEmail", "userEmail");

  const hostname = pick<string>(raw, "Hostname", "hostname") ?? pick<string>(raw, "Name", "name") ?? "";
  return {
    id: pick<string>(raw, "NodeID", "nodeId", "nodeID", "ID", "id") ?? hostname,
    name: pick<string>(raw, "Name", "name") ?? hostname,
    hostname,
    ips,
    ipv4: ips.find(isIPv4),
    ipv6: ips.find((x) => !isIPv4(x)),
    os: pick<string>(raw, "OS", "os"),
    user,
    identity,
    tags,
    authorized: pick<boolean>(raw, "authorized", "Authorized"),
    online,
    lastSeen: pick<string>(raw, "LastSeen", "lastSeen"),
    advertisesExitNode: pick<boolean>(raw, "AdvertisesExitNode", "advertisesExitNode") ?? false,
    isExitNodeUser: pick<boolean>(raw, "ExitNode", "exitNode"),
    advertisedRoutes: asStringArray(pick(raw, "AdvertisedRoutes", "advertisedRoutes")),
    enabledRoutes: asStringArray(pick(raw, "EnabledRoutes", "enabledRoutes")),
    keyExpiry: pick<string>(raw, "KeyExpiry", "keyExpiry", "expires", "Expires"),
    connectedToControl: pick<boolean>(raw, "connectedToControl", "ConnectedToControl"),
    keyExpiryDisabled: pick<boolean>(raw, "keyExpiryDisabled", "KeyExpiryDisabled"),
    clientConnectivity: pick<Record<string, unknown>>(raw, "clientConnectivity", "ClientConnectivity"),
    raw,
  };
}

/** Official extension excludes devices carrying this tag (verified from src/lib/tailscale.ts @ aac55db). */
export const MULLVAD_DEVICE_TAG = "tag:mullvad-exit-node";
export function isMullvad(d: Device): boolean {
  return d.tags.includes(MULLVAD_DEVICE_TAG);
}

export function normalizeService(raw: any): Service {
  const detailsRaw = pick<any[]>(raw, "details", "Details");
  const hosts: ServiceHost[] = [];
  if (Array.isArray(detailsRaw)) {
    for (const detail of detailsRaw) {
      const hostsRaw = pick<any[]>(detail, "hosts", "Hosts") ?? [];
      for (const h of hostsRaw) {
        const attrs: Record<string, unknown> = (pick<Record<string, unknown>>(h, "attrs", "attributes", "Attributes") ?? {}) as Record<
          string,
          unknown
        >;
        hosts.push({
          nodeId: pick<string>(h, "nodeId", "nodeID", "NodeID") ?? pick<string>(h, "id", "ID"),
          addresses: asStringArray(pick(h, "addresses", "Addresses")),
          ports: Array.isArray(pick(h, "ports", "Ports")) ? (pick<number[]>(h, "ports", "Ports") as number[]) : [],
          webHostname: pick<string>(attrs, "tailscale:web:hostname"),
          webPort: typeof attrs["tailscale:web:port"] === "number" ? (attrs["tailscale:web:port"] as number) : undefined,
          webTls: attrs["tailscale:web:tls"] === true,
        });
      }
    }
  }
  return {
    id: pick<string>(raw, "id", "ID", "resourceId", "ResourceID") ?? pick<string>(raw, "name", "Name") ?? "",
    resourceName: pick<string>(raw, "resourceName", "ResourceName", "name", "Name") ?? "",
    displayName: pick<string>(raw, "displayName", "DisplayName"),
    description: pick<string>(raw, "description", "Description"),
    visibility: pick<string>(raw, "visibility", "Visibility"),
    hosts,
  };
}

export function normalizeProfile(raw: any): TailnetProfile {
  return {
    name: pick<string>(raw, "name", "Name") ?? "",
    tailnet: pick<string>(raw, "tailnet", "Tailnet"),
    active: pick<boolean>(raw, "active", "Active"),
    authType: pick<string>(raw, "auth-type", "authType", "auth_type"),
  };
}

export function normalizeDnsConfiguration(raw: any): DnsConfiguration {
  // Verified shape (tscli 0.12.0): { "preferences": { "magicDNS": true } }
  const prefsObj = pick<Record<string, unknown>>(raw, "preferences", "Preferences") ?? {};
  const magic =
    pick<Record<string, unknown>>(raw, "magicDNS", "MagicDNS") ?? pick<Record<string, unknown>>(prefsObj, "magicDNS", "MagicDNS") ?? {};
  const splitRaw = pick<Record<string, unknown>>(raw, "splitDNS", "SplitDNS") ?? {};
  const splitDNS: Record<string, string[]> = {};
  for (const [domain, servers] of Object.entries(splitRaw)) {
    splitDNS[domain] = asStringArray(servers);
  }
  return {
    magicDNSEnabled: pick<boolean>(magic, "enabled", "Enabled") ?? pick<boolean>(raw, "magicDNSEnabled", "MagicDNSEnabled"),
    magicDNSRoot: pick<string>(magic, "dnsRoot", "DNSRoot") ?? pick<string>(raw, "magicDNSRoot", "MagicDNSRoot"),
    nameservers: asStringArray(pick(raw, "nameservers", "Nameservers")),
    searchPaths: asStringArray(pick(raw, "searchPaths", "SearchPaths")),
    splitDNS,
  };
}

export function isIPv4(ip: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
}

// ---------------------------------------------------------------------------
// Surge local data-plane (FR-B9 / ADR-0007) — READ-ONLY, "this machine ↔ peer" view.
// Verified shape: surge-cli proxy-runtime-status Tailnet --raw on Surge Mac 6.13.0.
// Never persist raw output (real FQDNs / node IDs / endpoints).
// ---------------------------------------------------------------------------

export interface SurgePeer {
  /** "n…CNTRL" — joins against Device.id (same nodeId space as the API) */
  stableId: string;
  /** peer FQDN as reported by Surge (name field) */
  fqdn: string;
  /** CGNAT addresses (fallback join key against Device.ips) */
  addresses?: string[];
  online: boolean;
  /** raw status string (online/relay/offline/…) */
  status?: string;
  /** CURRENT active path: "direct" | "relay" | undefined (unknown) */
  connectionType?: string;
  /** P2P capability: direct endpoint established (residual when offline — gate on online) */
  directAddress?: string;
  derpRegionID?: number;
  derpRegionCode?: string;
  handshakeCompleted?: boolean;
  latencyMs?: number;
  candidateEndpoints?: number;
}

export interface SurgeDataplane {
  /** tailnet module state, e.g. "ready" */
  state: string;
  selfName?: string;
  selfIPv4?: string;
  selfIPv6?: string;
  derpOnly?: boolean;
  homeDerpRegionID?: number;
  homeDerpRegionCode?: string;
  derpConnected: number;
  peers: SurgePeer[];
  netcheckLastSuccessAgo?: number;
  capturedAt: number;
}

export function normalizeSurgeDataplane(raw: any): SurgeDataplane {
  const t = pick<Record<string, unknown>>(raw, "tailscale", "Tailscale") ?? raw ?? {};
  const peersRaw = pick<any[]>(t, "peers", "Peers") ?? [];
  const peers: SurgePeer[] = peersRaw
    .map((p: any) => ({
      stableId: pick<string>(p, "stableID", "stableId", "StableID") ?? "",
      fqdn: pick<string>(p, "name", "Name") ?? "",
      addresses: asStringArray(pick(p, "addresses", "Addresses")),
      online: pick<boolean>(p, "online", "Online") === true,
      status: pick<string>(p, "status", "Status"),
      connectionType: pick<string>(p, "connectionType", "ConnectionType"),
      directAddress: pick<string>(p, "directAddress", "DirectAddress"),
      derpRegionID:
        typeof pick<number>(p, "derpRegionID", "derpRegionId") === "number"
          ? (pick<number>(p, "derpRegionID", "derpRegionId") as number)
          : undefined,
      derpRegionCode: pick<string>(p, "derpRegionCode", "DerpRegionCode"),
      handshakeCompleted: pick<boolean>(p, "handshakeCompleted", "HandshakeCompleted"),
      latencyMs:
        typeof pick<number>(p, "latencyMs", "LatencyMs") === "number" ? (pick<number>(p, "latencyMs", "LatencyMs") as number) : undefined,
      candidateEndpoints:
        typeof pick<number>(p, "candidateEndpoints") === "number" ? (pick<number>(p, "candidateEndpoints") as number) : undefined,
    }))
    .filter((p) => p.stableId || p.fqdn);
  const derpConns = pick<any[]>(t, "derpConnections", "DerpConnections") ?? [];
  const netcheck = pick<Record<string, unknown>>(t, "netcheck", "Netcheck") ?? {};
  return {
    state: pick<string>(t, "state", "State") ?? "unknown",
    selfName: pick<string>(t, "selfName", "SelfName"),
    selfIPv4: pick<string>(t, "selfIPv4", "SelfIPv4"),
    selfIPv6: pick<string>(t, "selfIPv6", "SelfIPv6"),
    derpOnly: pick<boolean>(t, "derpOnly", "DerpOnly") ?? false,
    homeDerpRegionID:
      typeof pick<number>(t, "homeDERPRegionID", "homeDerpRegionId") === "number"
        ? (pick<number>(t, "homeDERPRegionID", "homeDerpRegionId") as number)
        : undefined,
    homeDerpRegionCode: pick<string>(t, "homeDERPRegionCode", "HomeDERPRegionCode"),
    derpConnected: derpConns.length,
    peers,
    netcheckLastSuccessAgo:
      typeof pick<number>(netcheck, "lastSuccessAgo") === "number" ? (pick<number>(netcheck, "lastSuccessAgo") as number) : undefined,
    capturedAt: Date.now(),
  };
}

/**
 * Peer path badge (ADR-0007 semantics, null-safe). Distinguishes instantaneous
 * PATH from P2P CAPABILITY because the direct path is activity-driven: idle →
 * NAT mapping expires → session falls back to always-on DERP; traffic → hole is
 * re-punched → direct (verified on real machines, CLAUDE.md Ground truth).
 *  - `P2P · Nms`        — direct right now
 *  - `relay · P2P ready` — on DERP now, but a direct address exists: will
 *                          upgrade on its own as soon as traffic flows
 *  - `relay · DERP xx`  — relayed with no known direct path (real hole-punch
 *                          failure candidate if traffic is flowing)
 */
export function dataplaneBadge(peer: SurgePeer | undefined): string | undefined {
  if (!peer) return undefined;
  if (!peer.online || !peer.handshakeCompleted) return undefined; // residual fields are meaningless (ADR-0007 §2)
  const ready = !!peer.directAddress;
  if (peer.connectionType === "direct") return peer.latencyMs ? `P2P · ${peer.latencyMs}ms` : "P2P";
  if (peer.connectionType === "relay") {
    if (ready) return "relay · P2P ready";
    return `relay · DERP ${peer.derpRegionCode ?? peer.derpRegionID ?? "?"}`;
  }
  if (ready) return "P2P ready"; // capability known but current sample carries no active path type
  return undefined;
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export interface GlobalPreferences {
  tscliPath?: string;
  tailnetOverride?: string;
  /** background API refresh target: "10s"|"30s"|"1m"|"5m"|"10m"|"30m"|"1h" (default "1m") */
  refreshInterval?: string;
  /** explicit self-device mapping (CLAUDE.md Ground truth: Surge hides CGNAT IPs, names may not match) */
  selfDeviceName?: string;
  debugLogging?: boolean;
  adminConsoleURL?: string;
  // Surge local data-plane channel (FR-B9 / ADR-0007) — explicit opt-in, default off
  surgeDataplaneEnabled?: boolean;
  surgeCliPath?: string;
  /** FR-C5 Write Protection default (true = block write API calls); the toggle command overrides persistently */
  writeProtection?: boolean;
  // status (command-level, visible in that command's getPreferenceValues)
  statusShowHostname?: boolean;
  statusShowIP?: boolean;
  statusShowTailnetName?: boolean;
  // menubar (command-level)
  menubarShowHostname?: boolean;
  menubarShowIP?: boolean;
  menubarShowTailnetName?: boolean;
  menubarIconStyle?: "tscli_logo" | "status_dot";
}
