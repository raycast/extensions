import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { runAppleScript } from "@raycast/utils";

const execFileAsync = promisify(execFile);

export const NETWORKSETUP_BIN = "/usr/sbin/networksetup";
export const OSASCRIPT_BIN = "/usr/bin/osascript";
export const OPEN_BIN = "/usr/bin/open";

export const WIFI_SETTINGS_URL = "x-apple.systempreferences:com.apple.wifi-settings-extension";
export const LOCATION_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices";

export const RSSI_MATCH_TOLERANCE_DBM = 6;

const COMMAND_TIMEOUT_MS = 15_000;
const SCAN_TIMEOUT_MS = 25_000;

export type ScanMode = "cached" | "full";

export type WifiSecurityType =
  | "Open"
  | "OWE"
  | "WEP"
  | "WPA Personal"
  | "WPA/WPA2 Personal"
  | "WPA2 Personal"
  | "WPA2/WPA3 Personal"
  | "WPA3 Personal"
  | "WPA Enterprise"
  | "WPA2 Enterprise"
  | "WPA3 Enterprise"
  | "Secured";

export interface NearbyNetwork {
  readonly ssid: string;
  readonly rssi: number;
  readonly noise: number;
  readonly channel: number | null;
  readonly security: WifiSecurityType;
  readonly isSecured: boolean;
  readonly securityCodes: readonly number[];
}

export interface ScanAccessPoint {
  readonly ssid: string | null;
  readonly rssi: number;
  readonly noise: number;
  readonly channel: number | null;
  readonly security: WifiSecurityType;
  readonly isSecured: boolean;
  readonly securityCodes: readonly number[];
}

export interface CoreWlanScanResult {
  readonly interfaceName: string | null;
  readonly powerOn: boolean;
  readonly isAssociated: boolean;
  readonly currentSsid: string | null;
  readonly currentRssi: number | null;
  readonly currentNoise: number | null;
  readonly currentChannel: number | null;
  readonly currentSecurityCode: number | null;
  readonly isRedacted: boolean;
  readonly knownSsidsAvailable?: boolean;
  readonly linkChangedDuringScan?: boolean;
  readonly scanMode?: ScanMode;
  readonly knownSsids: readonly string[];
  readonly networks: readonly NearbyNetwork[];
  readonly accessPoints?: readonly ScanAccessPoint[];
}

export interface KnownNetworkItem {
  readonly ssid: string;
  readonly status: "connected" | "in-range" | "out-of-range";
  readonly rssi: number | null;
  readonly security: WifiSecurityType | null;
  readonly isSecured: boolean | null;
  readonly isInferredConnection?: boolean;
  readonly isSaved?: boolean;
}

export interface WifiState {
  readonly interfaceName: string;
  readonly isPowerOn: boolean;
  readonly isAssociated: boolean;
  readonly currentSsid: string | null;
  readonly currentRssi: number | null;
  readonly currentChannel: number | null;
  readonly currentSecurity: WifiSecurityType | null;
  readonly hasHiddenConnectedNetwork: boolean;
  readonly isRedacted: boolean;
  readonly hasScanResults?: boolean;
  readonly knownSsidsAvailable?: boolean;
  readonly knownSsids: readonly string[];
  readonly availableKnownNetworks: readonly KnownNetworkItem[];
  readonly availableNetworks: readonly NearbyNetwork[];
  readonly outOfRangeKnownNetworks: readonly KnownNetworkItem[];
  readonly fetchedAt: number;
}

export type NetworkRowKind =
  "connected" | "connected-hidden" | "saved-in-range" | "new-open" | "new-secured" | "saved-out-of-range";

export type RowActionId =
  | "disconnect"
  | "connect"
  | "rename"
  | "reset-name"
  | "forget"
  | "refresh"
  | "toggle-power"
  | "join-other"
  | "open-settings";

export interface RowActionSpec {
  readonly primary: RowActionId;
  readonly secondary: readonly RowActionId[];
  readonly global: readonly RowActionId[];
}

interface RawCoreWlanNetwork {
  readonly ssid?: unknown;
  readonly rssi?: unknown;
  readonly noise?: unknown;
  readonly channel?: unknown;
  readonly securityCodes?: unknown;
}

interface RawCoreWlanPayload {
  readonly interfaceName?: unknown;
  readonly powerOn?: unknown;
  readonly isAssociated?: unknown;
  readonly currentSsid?: unknown;
  readonly currentRssi?: unknown;
  readonly currentNoise?: unknown;
  readonly currentChannel?: unknown;
  readonly currentSecurityCode?: unknown;
  readonly knownSsidsAvailable?: unknown;
  readonly linkChangedDuringScan?: unknown;
  readonly knownSsids?: unknown;
  readonly networks?: unknown;
}

/**
 * Validates a macOS network interface name (for example, `en0`).
 */
export function assertValidInterface(iface: string): string {
  const trimmed = iface.trim();
  if (!/^[a-zA-Z0-9]+$/.test(trimmed)) {
    throw new Error(`Invalid Wi-Fi interface name: "${iface}"`);
  }
  return trimmed;
}

/**
 * Validates an SSID before passing it to system binaries via argument arrays.
 * Preserves whitespace, quotes, shell metacharacters, newlines, and emoji,
 * while rejecting empty values and NUL bytes.
 */
export function assertValidSsid(ssid: string): string {
  if (ssid.length === 0) {
    throw new Error("SSID cannot be empty.");
  }
  if (ssid.includes("\0")) {
    throw new Error("SSID contains a NUL byte.");
  }
  return ssid;
}

/**
 * Escapes an arbitrary string into a safe AppleScript double-quoted string expression.
 * Handles backslashes, double quotes, carriage returns, and line feeds, and rejects NUL bytes.
 */
export function escapeAppleScriptString(value: string): string {
  if (value.includes("\0")) {
    throw new Error("AppleScript value contains a NUL byte.");
  }
  const normalized = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const segments = normalized.split("\r\n").flatMap((part, idx, arr) => {
    const subParts = part.split("\n").flatMap((line, lineIdx, lineArr) => {
      const crParts = line.split("\r").flatMap((cr, crIdx, crArr) => {
        const quoted = `"${cr}"`;
        return crIdx < crArr.length - 1 ? [quoted, "return"] : [quoted];
      });
      return lineIdx < lineArr.length - 1 ? [...crParts, "linefeed"] : crParts;
    });
    return idx < arr.length - 1 ? [...subParts, "return", "linefeed"] : subParts;
  });

  return segments.join(" & ");
}

/**
 * Builds an AppleScript `on run argv` command and argument tuple for forgetting a saved network
 * via `networksetup -removepreferredwirelessnetwork` with macOS administrator privileges.
 */
export function buildForgetNetworkAppleScript(
  iface: string,
  ssid: string,
): { readonly script: string; readonly args: readonly [string, string] } {
  const validIface = assertValidInterface(iface);
  const validSsid = assertValidSsid(ssid);
  const script = [
    "on run argv",
    "  set ifaceName to item 1 of argv",
    "  set networkSsid to item 2 of argv",
    `  do shell script "${NETWORKSETUP_BIN} -removepreferredwirelessnetwork " & quoted form of ifaceName & " " & quoted form of networkSsid with administrator privileges`,
    "end run",
  ].join("\n");
  return { script, args: [validIface, validSsid] };
}

/**
 * Parses `networksetup -listallhardwareports` output and returns the Wi-Fi device name (e.g. `en0`).
 */
export function parseHardwarePorts(output: string): string | null {
  const blocks = output.split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let isWifiPort = false;
    let device: string | null = null;
    for (const line of lines) {
      const portMatch = /^Hardware Port:\s*(.+)$/i.exec(line.trim());
      if (portMatch) {
        const portName = portMatch[1].trim().toLowerCase();
        if (portName === "wi-fi" || portName === "airport") {
          isWifiPort = true;
        }
      }
      const deviceMatch = /^Device:\s*([a-zA-Z0-9]+)$/i.exec(line.trim());
      if (deviceMatch) {
        device = deviceMatch[1].trim();
      }
    }
    if (isWifiPort && device) {
      return device;
    }
  }
  return null;
}

/**
 * Parses `networksetup -getairportpower <iface>` output into a boolean.
 */
export function parseAirportPower(output: string): boolean {
  const match = /:\s*(On|Off)\s*$/im.exec(output.trim());
  if (!match) {
    throw new Error(`Unexpected airport power output: ${output.trim() || "(empty)"}`);
  }
  return match[1].toLowerCase() === "on";
}

/**
 * Parses `networksetup -listpreferredwirelessnetworks <iface>` output into ordered SSIDs.
 * Preserves leading/trailing spaces inside an SSID while stripping the single tab prefix.
 */
export function parsePreferredNetworks(output: string): string[] {
  const lines = output.split(/\r?\n/);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    if (
      rawLine.startsWith("Preferred networks on ") ||
      rawLine.startsWith("There are no preferred wireless networks")
    ) {
      continue;
    }
    if (!rawLine.startsWith("\t")) {
      if (rawLine.trim().length === 0) {
        continue;
      }
      if (!seen.has(rawLine)) {
        seen.add(rawLine);
        result.push(rawLine);
      }
      continue;
    }
    const ssid = rawLine.slice(1);
    if (ssid.length > 0 && !seen.has(ssid)) {
      seen.add(ssid);
      result.push(ssid);
    }
  }

  return result;
}

/**
 * Maps CoreWLAN `CWSecurity` integer enum codes reported by `CWNetwork.supportsSecurity(_:)`
 * into a human-readable security label and whether credentials are required.
 * Ordered by specificity per `CoreWLANTypes.h`.
 */
export function mapCoreWlanSecurity(supportedCodes: readonly number[]): {
  readonly security: WifiSecurityType;
  readonly isSecured: boolean;
} {
  const codes = new Set(supportedCodes);

  if (codes.has(12)) return { security: "WPA3 Enterprise", isSecured: true };
  if (codes.has(9)) return { security: "WPA2 Enterprise", isSecured: true };
  if (codes.has(7) || codes.has(8) || codes.has(10)) {
    return { security: "WPA Enterprise", isSecured: true };
  }
  if (codes.has(13)) return { security: "WPA2/WPA3 Personal", isSecured: true };
  if (codes.has(11)) return { security: "WPA3 Personal", isSecured: true };
  if (codes.has(4)) return { security: "WPA2 Personal", isSecured: true };
  if (codes.has(3)) return { security: "WPA/WPA2 Personal", isSecured: true };
  if (codes.has(2) || codes.has(5)) return { security: "WPA Personal", isSecured: true };
  if (codes.has(1) || codes.has(6)) return { security: "WEP", isSecured: true };
  if (codes.has(14) || codes.has(15)) return { security: "OWE", isSecured: false };
  if (codes.has(0)) return { security: "Open", isSecured: false };

  return { security: "Secured", isSecured: true };
}

function isRedactedSsidValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value !== "string") {
    return true;
  }
  return value.length === 0 || value === "<redacted>";
}

function toFiniteNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function isPreferredConnectedBssid(
  candidate: NearbyNetwork,
  currentSsid: string | null,
  currentChannel: number | null,
  currentRssi: number | null,
): boolean {
  if (currentSsid === null || candidate.ssid !== currentSsid || currentChannel === null) {
    return false;
  }
  if (candidate.channel !== currentChannel) {
    return false;
  }
  return currentRssi === null || Math.abs(candidate.rssi - currentRssi) <= RSSI_MATCH_TOLERANCE_DBM;
}

function shouldPreferCandidateNetwork(params: {
  readonly existing: NearbyNetwork;
  readonly candidate: NearbyNetwork;
  readonly currentSsid: string | null;
  readonly currentChannel: number | null;
  readonly currentRssi: number | null;
}): boolean {
  const { existing, candidate, currentSsid, currentChannel, currentRssi } = params;
  const candidatePreferred = isPreferredConnectedBssid(candidate, currentSsid, currentChannel, currentRssi);
  const existingPreferred = isPreferredConnectedBssid(existing, currentSsid, currentChannel, currentRssi);
  if (candidatePreferred !== existingPreferred) {
    return candidatePreferred;
  }
  return candidate.rssi > existing.rssi;
}

/**
 * Parses JSON output from the CoreWLAN JXA bridge and deduplicates multi-BSSID entries per SSID.
 * `isRedacted` is true only when scanned SSIDs themselves are redacted (never solely because
 * `CWInterface.ssid()` is null under `osascript`).
 */
export function parseCoreWlanScanOutput(jsonText: string): CoreWlanScanResult {
  let raw: RawCoreWlanPayload;
  try {
    raw = JSON.parse(jsonText) as RawCoreWlanPayload;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse CoreWLAN scan output: ${message}`);
  }

  const interfaceName =
    typeof raw.interfaceName === "string" && raw.interfaceName.trim().length > 0 ? raw.interfaceName.trim() : null;
  const powerOn = Boolean(raw.powerOn);
  const currentChannel = toFiniteNumberOrNull(raw.currentChannel);
  const currentSecurityCode = toFiniteNumberOrNull(raw.currentSecurityCode);
  const isAssociated = Boolean(raw.isAssociated || (powerOn && currentChannel !== null && currentChannel > 0));
  const currentSsid =
    isAssociated && typeof raw.currentSsid === "string" && !isRedactedSsidValue(raw.currentSsid)
      ? raw.currentSsid
      : null;
  const currentRssi = toFiniteNumberOrNull(raw.currentRssi);
  const currentNoise = toFiniteNumberOrNull(raw.currentNoise);

  const knownSsids: string[] = [];
  if (Array.isArray(raw.knownSsids)) {
    const seenKnown = new Set<string>();
    for (const item of raw.knownSsids) {
      if (typeof item === "string" && item.length > 0 && !seenKnown.has(item)) {
        seenKnown.add(item);
        knownSsids.push(item);
      }
    }
  }

  const rawNetworks = Array.isArray(raw.networks) ? (raw.networks as RawCoreWlanNetwork[]) : [];
  const accessPoints: ScanAccessPoint[] = [];
  const bySsid = new Map<string, NearbyNetwork>();
  let redactedNetworkCount = 0;

  for (const entry of rawNetworks) {
    const rssi = toFiniteNumberOrNull(entry.rssi) ?? -100;
    const noise = toFiniteNumberOrNull(entry.noise) ?? 0;
    const channel = toFiniteNumberOrNull(entry.channel);
    const securityCodes = Array.isArray(entry.securityCodes)
      ? entry.securityCodes.filter((code): code is number => typeof code === "number" && Number.isFinite(code))
      : [];
    const { security, isSecured } = mapCoreWlanSecurity(securityCodes);

    if (isRedactedSsidValue(entry.ssid)) {
      redactedNetworkCount += 1;
      accessPoints.push({ ssid: null, rssi, noise, channel, security, isSecured, securityCodes });
      continue;
    }

    const ssid = entry.ssid as string;
    const candidate: NearbyNetwork = { ssid, rssi, noise, channel, security, isSecured, securityCodes };
    accessPoints.push(candidate);

    const existing = bySsid.get(ssid);
    if (!existing || shouldPreferCandidateNetwork({ existing, candidate, currentSsid, currentChannel, currentRssi })) {
      bySsid.set(ssid, candidate);
    }
  }

  const networks = Array.from(bySsid.values()).sort((a, b) => b.rssi - a.rssi || a.ssid.localeCompare(b.ssid));
  const isRedacted = powerOn && rawNetworks.length > 0 && redactedNetworkCount === rawNetworks.length;
  const knownSsidsAvailable = raw.knownSsidsAvailable !== false;
  const linkChangedDuringScan = raw.linkChangedDuringScan === true;

  return {
    interfaceName,
    powerOn,
    isAssociated,
    currentSsid,
    currentRssi,
    currentNoise,
    currentChannel,
    currentSecurityCode,
    isRedacted,
    knownSsidsAvailable,
    linkChangedDuringScan,
    knownSsids,
    networks,
    accessPoints,
  };
}

/**
 * Converts an RSSI value in dBm (-100..-40) into a 0..100 signal strength percentage.
 */
export function rssiToPercent(rssi: number): number {
  return Math.max(0, Math.min(100, Math.round(((rssi + 100) / 60) * 100)));
}

/**
 * Formats an RSSI value into a user-friendly signal quality label and percentage.
 */
export function formatSignalLabel(rssi: number | null): string {
  if (rssi === null) {
    return "Out of Range";
  }
  const percent = rssiToPercent(rssi);
  if (rssi >= -55) return `Excellent (${percent}%)`;
  if (rssi >= -67) return `Good (${percent}%)`;
  if (rssi >= -78) return `Fair (${percent}%)`;
  return `Weak (${percent}%)`;
}

function matchesCurrentSecurity(net: Pick<ScanAccessPoint, "securityCodes">, currentSecurityCode: number): boolean {
  if (net.securityCodes.includes(currentSecurityCode)) {
    return true;
  }
  // WPA2/WPA3 Personal transition APs (code 13) accept WPA2 Personal (4) or WPA3 Personal (11) clients.
  if (currentSecurityCode === 4 || currentSecurityCode === 11) {
    return net.securityCodes.includes(13);
  }
  return false;
}

function resolveConnectedNetwork(params: {
  readonly knownSet: ReadonlySet<string>;
  readonly scan: CoreWlanScanResult;
}): { readonly ssid: string | null; readonly isInferred: boolean } {
  const { knownSet, scan } = params;
  if (scan.currentSsid !== null) {
    return { ssid: scan.currentSsid, isInferred: false };
  }
  if (
    scan.linkChangedDuringScan ||
    !scan.isAssociated ||
    scan.currentChannel === null ||
    scan.currentSecurityCode === null ||
    scan.currentRssi === null
  ) {
    return { ssid: null, isInferred: false };
  }

  // Match against every raw AP entry before SSID deduplication, scoped to saved profiles
  // (`knownSet`) so multi-SSID enterprise/campus APs sharing a radio with unsaved SSIDs
  // still resolve the single connected saved network cleanly.
  const candidatesPool: readonly ScanAccessPoint[] = scan.accessPoints ?? scan.networks;
  const matchingSavedSsids = new Set<string>();
  for (const ap of candidatesPool) {
    if (ap.ssid === null || !knownSet.has(ap.ssid)) {
      continue;
    }
    if (ap.channel !== scan.currentChannel) {
      continue;
    }
    if (!matchesCurrentSecurity(ap, scan.currentSecurityCode)) {
      continue;
    }
    if (Math.abs(ap.rssi - scan.currentRssi) > RSSI_MATCH_TOLERANCE_DBM) {
      continue;
    }
    matchingSavedSsids.add(ap.ssid);
  }

  if (matchingSavedSsids.size === 1) {
    const [onlySsid] = matchingSavedSsids;
    return { ssid: onlySsid, isInferred: true };
  }
  return { ssid: null, isInferred: false };
}

/**
 * Groups networks into the three UI sections:
 * 1. `availableKnownNetworks`: saved and in range (connected first, then sorted by signal).
 * 2. `availableNetworks`: in range and not saved (sorted by signal).
 * 3. `outOfRangeKnownNetworks`: saved and out of range (sorted alphabetically).
 *
 * When macOS redacts `CWInterface.ssid()` under `osascript` without Location Services,
 * a saved network is promoted to `"connected"` only when it is the sole distinct SSID
 * across all scanned access points matching the active channel, security, and ±6 dBm RSSI.
 */
export function buildWifiSections(params: {
  readonly knownSsids: readonly string[];
  readonly scan: CoreWlanScanResult;
}): {
  readonly resolvedCurrentSsid: string | null;
  readonly hasHiddenConnectedNetwork: boolean;
  readonly availableKnownNetworks: readonly KnownNetworkItem[];
  readonly availableNetworks: readonly NearbyNetwork[];
  readonly outOfRangeKnownNetworks: readonly KnownNetworkItem[];
  readonly isRedacted: boolean;
} {
  const { knownSsids, scan } = params;
  const nearbyMap = new Map<string, NearbyNetwork>();
  for (const net of scan.networks) {
    nearbyMap.set(net.ssid, net);
  }

  const knownSet = new Set(knownSsids);
  const { ssid: resolvedCurrentSsid, isInferred: isInferredConnection } = resolveConnectedNetwork({
    knownSet,
    scan,
  });
  const hasHiddenConnectedNetwork = scan.isAssociated && resolvedCurrentSsid === null;
  const connected: KnownNetworkItem[] = [];
  const inRange: KnownNetworkItem[] = [];
  const outOfRange: KnownNetworkItem[] = [];

  if (resolvedCurrentSsid) {
    const match = nearbyMap.get(resolvedCurrentSsid);
    connected.push({
      ssid: resolvedCurrentSsid,
      status: "connected",
      rssi: scan.currentRssi ?? match?.rssi ?? null,
      security:
        match?.security ??
        (scan.currentSecurityCode !== null ? mapCoreWlanSecurity([scan.currentSecurityCode]).security : null),
      isSecured:
        match?.isSecured ??
        (scan.currentSecurityCode !== null ? mapCoreWlanSecurity([scan.currentSecurityCode]).isSecured : null),
      isInferredConnection,
      isSaved: knownSet.has(resolvedCurrentSsid),
    });
  }

  for (const ssid of knownSsids) {
    if (ssid === resolvedCurrentSsid) {
      continue;
    }
    const match = nearbyMap.get(ssid);
    if (match) {
      inRange.push({
        ssid,
        status: "in-range",
        rssi: match.rssi,
        security: match.security,
        isSecured: match.isSecured,
      });
    } else {
      outOfRange.push({
        ssid,
        status: "out-of-range",
        rssi: null,
        security: null,
        isSecured: null,
      });
    }
  }

  inRange.sort((a, b) => (b.rssi ?? -100) - (a.rssi ?? -100) || a.ssid.localeCompare(b.ssid));
  outOfRange.sort((a, b) => a.ssid.localeCompare(b.ssid));

  const availableNetworks = scan.networks
    .filter((net) => !knownSet.has(net.ssid) && net.ssid !== resolvedCurrentSsid)
    .sort((a, b) => b.rssi - a.rssi || a.ssid.localeCompare(b.ssid));

  return {
    resolvedCurrentSsid,
    hasHiddenConnectedNetwork,
    availableKnownNetworks: [...connected, ...inRange],
    availableNetworks,
    outOfRangeKnownNetworks: outOfRange,
    isRedacted: scan.isRedacted,
  };
}

/**
 * Merges a fast Stage 2 cached snapshot onto an existing Stage 1/previous snapshot
 * so an empty OS kernel cache does not temporarily clear known/available rows while
 * Stage 3 runs. Always replaces immediately when Wi-Fi power, association, or known
 * profile list changed, or when the cached scan actually returned scanned networks.
 */
export function mergeCachedStageSnapshot(previous: WifiState | undefined, next: WifiState): WifiState {
  if (!previous || !next.isPowerOn || next.isRedacted) {
    return next;
  }

  const nextHasScanned =
    next.hasScanResults ??
    (next.availableNetworks.length > 0 || next.availableKnownNetworks.some((item) => item.status !== "connected"));
  const prevHasScanned =
    previous.hasScanResults ?? (previous.availableKnownNetworks.length > 0 || previous.availableNetworks.length > 0);
  const effectiveNextKnownSsids =
    next.knownSsidsAvailable === false && previous.knownSsidsAvailable !== false
      ? previous.knownSsids
      : next.knownSsids;
  const sameKnownList =
    previous.knownSsids.length === effectiveNextKnownSsids.length &&
    previous.knownSsids.every((ssid, idx) => ssid === effectiveNextKnownSsids[idx]);

  if (
    !nextHasScanned &&
    prevHasScanned &&
    previous.isPowerOn &&
    next.isAssociated === previous.isAssociated &&
    sameKnownList
  ) {
    const incomingConnected = next.availableKnownNetworks.find((item) => item.status === "connected");
    const canKeepConnectedIdentity =
      !next.isAssociated || (next.currentSsid !== null && next.currentSsid === previous.currentSsid);

    if (canKeepConnectedIdentity) {
      const updatedKnown = incomingConnected
        ? previous.availableKnownNetworks.map((item) =>
            item.status === "connected" && item.ssid === incomingConnected.ssid ? incomingConnected : item,
          )
        : previous.availableKnownNetworks;
      return {
        ...previous,
        currentRssi: next.currentRssi,
        currentChannel: next.currentChannel,
        currentSecurity: next.currentSecurity,
        knownSsidsAvailable: next.knownSsidsAvailable ?? previous.knownSsidsAvailable,
        knownSsids: effectiveNextKnownSsids,
        availableKnownNetworks: updatedKnown,
      };
    }

    const demotedKnown = previous.availableKnownNetworks
      .filter((item) => !incomingConnected || item.ssid !== incomingConnected.ssid)
      .map((item) => (item.status === "connected" ? { ...item, status: "in-range" as const } : item))
      .sort((a, b) => (b.rssi ?? -100) - (a.rssi ?? -100) || a.ssid.localeCompare(b.ssid));

    const mergedKnown = incomingConnected ? [incomingConnected, ...demotedKnown] : demotedKnown;
    const mergedOutOfRange = incomingConnected
      ? previous.outOfRangeKnownNetworks.filter((item) => item.ssid !== incomingConnected.ssid)
      : previous.outOfRangeKnownNetworks;

    return {
      ...previous,
      isAssociated: next.isAssociated,
      currentSsid: next.currentSsid,
      currentRssi: next.currentRssi,
      currentChannel: next.currentChannel,
      currentSecurity: next.currentSecurity,
      hasHiddenConnectedNetwork: next.isAssociated && next.currentSsid === null,
      knownSsidsAvailable: next.knownSsidsAvailable ?? previous.knownSsidsAvailable,
      availableKnownNetworks: mergedKnown,
      outOfRangeKnownNetworks: mergedOutOfRange,
      knownSsids: effectiveNextKnownSsids,
    };
  }

  return next;
}

/**
 * Returns the primary, secondary, and global action order for a given network row state.
 */
export function getNetworkRowActionSpec(
  kind: NetworkRowKind,
  options?: { readonly hasAlias?: boolean; readonly isSaved?: boolean },
): RowActionSpec {
  const baseGlobal: readonly RowActionId[] = ["refresh", "toggle-power", "join-other", "open-settings"];
  const renameActions: readonly RowActionId[] = options?.hasAlias ? ["rename", "reset-name"] : ["rename"];

  switch (kind) {
    case "connected":
      return {
        primary: "disconnect",
        secondary: options?.isSaved === false ? renameActions : [...renameActions, "forget"],
        global: baseGlobal,
      };
    case "connected-hidden":
      return {
        primary: "disconnect",
        secondary: [],
        global: baseGlobal,
      };
    case "saved-in-range":
      return {
        primary: "connect",
        secondary: [...renameActions, "forget"],
        global: baseGlobal,
      };
    case "new-open":
    case "new-secured":
      return {
        primary: "connect",
        secondary: renameActions,
        global: baseGlobal,
      };
    case "saved-out-of-range":
      return {
        primary: "refresh",
        secondary: [...renameActions, "forget"],
        global: ["toggle-power", "join-other", "open-settings"],
      };
  }
}

const COREWLAN_SNAPSHOT_JXA = `
ObjC.import("CoreWLAN");
function run(argv) {
  const mode = argv[0] === "cached" ? "cached" : "full";
  const client = $.CWWiFiClient.sharedWiFiClient;
  const iface = client.interface;
  if (!iface) {
    return JSON.stringify({
      interfaceName: null,
      powerOn: false,
      isAssociated: false,
      currentSsid: null,
      currentRssi: null,
      currentNoise: null,
      currentChannel: null,
      currentSecurityCode: null,
      knownSsidsAvailable: false,
      linkChangedDuringScan: false,
      knownSsids: [],
      networks: []
    });
  }

  function readLinkState() {
    const pwr = Boolean(iface.powerOn);
    const chObj = iface.wlanChannel;
    const rawCh = chObj ? Number(chObj.channelNumber) : NaN;
    const ch = Number.isFinite(rawCh) && rawCh > 0 ? rawCh : null;
    const assoc = Boolean(pwr && ch !== null);
    const ssidObj = iface.ssid;
    const ssid = ssidObj && ssidObj.js ? ssidObj.js : null;
    const rssi = assoc ? Number(iface.rssiValue) : null;
    const noise = assoc ? Number(iface.noiseMeasurement) : null;
    const rawSec = assoc ? Number(iface.security) : NaN;
    const secCode = Number.isFinite(rawSec) ? rawSec : null;
    return { pwr, ch, assoc, ssid, rssi, noise, secCode };
  }

  const interfaceName = iface.interfaceName && iface.interfaceName.js ? iface.interfaceName.js : null;
  const preLink = readLinkState();

  const knownSsids = [];
  let knownSsidsAvailable = false;
  const cfg = iface.configuration;
  const isNilCfg = !cfg || Boolean(cfg.isNil && cfg.isNil());
  const profiles = !isNilCfg && cfg.networkProfiles ? cfg.networkProfiles.array : null;
  if (profiles) {
    knownSsidsAvailable = true;
    for (let i = 0; i < profiles.count; i++) {
      const profile = profiles.objectAtIndex(i);
      if (profile.ssid && profile.ssid.js) {
        knownSsids.push(profile.ssid.js);
      }
    }
  }

  const securityCodesList = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const networks = [];
  if (preLink.pwr) {
    let scanSet;
    if (mode === "cached") {
      scanSet = iface.cachedScanResults;
    } else {
      const scanErr = Ref();
      scanSet = iface.scanForNetworksWithNameError($(), scanErr);
      const errObj = scanErr[0];
      const hasErr = Boolean(errObj && !(errObj.isNil && errObj.isNil()));
      const isNilSet = !scanSet || Boolean(scanSet.isNil && scanSet.isNil());
      if (isNilSet || hasErr) {
        const errDesc =
          hasErr && errObj.localizedDescription
            ? ObjC.unwrap(errObj.localizedDescription)
            : "CoreWLAN scan failed.";
        throw new Error(String(errDesc || "CoreWLAN scan failed."));
      }
    }
    if (scanSet && !(scanSet.isNil && scanSet.isNil()) && scanSet.allObjects) {
      const arr = scanSet.allObjects;
      for (let i = 0; i < arr.count; i++) {
        const net = arr.objectAtIndex(i);
        const ssidObj = net.ssid;
        const ssid = ssidObj && ssidObj.js ? ssidObj.js : null;
        const rawNetCh = net.wlanChannel ? Number(net.wlanChannel.channelNumber) : NaN;
        const ch = Number.isFinite(rawNetCh) && rawNetCh > 0 ? rawNetCh : null;
        const supported = [];
        for (const code of securityCodesList) {
          if (net.supportsSecurity(code)) {
            supported.push(code);
          }
        }
        networks.push({
          ssid,
          rssi: Number(net.rssiValue),
          noise: Number(net.noiseMeasurement),
          channel: ch,
          securityCodes: supported
        });
      }
    }
  }

  const postLink = readLinkState();
  const linkChangedDuringScan =
    mode === "full" &&
    (preLink.pwr !== postLink.pwr ||
      preLink.assoc !== postLink.assoc ||
      preLink.ssid !== postLink.ssid ||
      preLink.ch !== postLink.ch);

  return JSON.stringify({
    interfaceName,
    powerOn: postLink.pwr,
    isAssociated: postLink.assoc,
    currentSsid: postLink.ssid,
    currentRssi: postLink.rssi,
    currentNoise: postLink.noise,
    currentChannel: postLink.ch,
    currentSecurityCode: postLink.secCode,
    knownSsidsAvailable,
    linkChangedDuringScan,
    knownSsids,
    networks
  });
}
`.trim();

const COREWLAN_DISASSOCIATE_JXA = `
ObjC.import("CoreWLAN");
const iface = $.CWWiFiClient.sharedWiFiClient.interface;
if (!iface) {
  throw new Error("No Wi-Fi interface found.");
}
iface.disassociate;
"ok";
`.trim();

export interface ScanOptions {
  readonly fresh?: boolean;
}

let inFlightFullScan: Promise<CoreWlanScanResult> | null = null;

/**
 * Invalidates any currently coalesced in-flight full scan so subsequent post-action
 * scans do not reuse state captured prior to a Wi-Fi power or association change.
 */
export function invalidateInFlightScan(): void {
  inFlightFullScan = null;
}

/**
 * Returns true while a full CoreWLAN scan subprocess is currently executing.
 */
export function isScanInFlight(): boolean {
  return inFlightFullScan !== null;
}

/**
 * Returns the macOS Wi-Fi interface device name (for example, `en0`).
 */
export async function getWifiInterface(): Promise<string> {
  const { stdout } = await execFileAsync(NETWORKSETUP_BIN, ["-listallhardwareports"], {
    timeout: COMMAND_TIMEOUT_MS,
  });
  const iface = parseHardwarePorts(stdout);
  if (!iface) {
    throw new Error("Could not find a Wi-Fi hardware port on this Mac.");
  }
  return assertValidInterface(iface);
}

/**
 * Returns whether Wi-Fi radio power is currently on for the given interface.
 */
export async function getWifiPower(iface: string): Promise<boolean> {
  const validIface = assertValidInterface(iface);
  const { stdout } = await execFileAsync(NETWORKSETUP_BIN, ["-getairportpower", validIface], {
    timeout: COMMAND_TIMEOUT_MS,
  });
  return parseAirportPower(stdout);
}

/**
 * Turns Wi-Fi radio power on or off for the given interface.
 */
export async function setWifiPower(iface: string, enabled: boolean): Promise<void> {
  const validIface = assertValidInterface(iface);
  const stateArg = enabled ? "on" : "off";
  const { stdout, stderr } = await execFileAsync(NETWORKSETUP_BIN, ["-setairportpower", validIface, stateArg], {
    timeout: COMMAND_TIMEOUT_MS,
  });
  const errorOutput = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
  if (errorOutput.length > 0) {
    throw new Error(errorOutput);
  }
}

/**
 * Lists preferred (saved) Wi-Fi network SSIDs for the given interface.
 */
export async function listKnownNetworks(iface: string): Promise<string[]> {
  const validIface = assertValidInterface(iface);
  const { stdout } = await execFileAsync(NETWORKSETUP_BIN, ["-listpreferredwirelessnetworks", validIface], {
    timeout: COMMAND_TIMEOUT_MS,
  });
  return parsePreferredNetworks(stdout);
}

/**
 * Queries macOS CoreWLAN in a single `osascript` subprocess.
 * - `"cached"`: reads `CWInterface.cachedScanResults` + profiles + link state (~90 ms).
 * - `"full"`: performs an active `scanForNetworksWithName:error:` and deduplicates concurrent calls.
 */
export function scanCoreWlan(mode: ScanMode = "full", options?: ScanOptions): Promise<CoreWlanScanResult> {
  if (mode === "full" && !options?.fresh && inFlightFullScan) {
    return inFlightFullScan;
  }

  const runPromise = execFileAsync(OSASCRIPT_BIN, ["-l", "JavaScript", "-e", COREWLAN_SNAPSHOT_JXA, mode], {
    timeout: mode === "cached" ? COMMAND_TIMEOUT_MS : SCAN_TIMEOUT_MS,
  }).then(({ stdout }) => ({ ...parseCoreWlanScanOutput(stdout), scanMode: mode }));

  if (mode === "full") {
    const trackedPromise: Promise<CoreWlanScanResult> = runPromise.finally(() => {
      if (inFlightFullScan === trackedPromise) {
        inFlightFullScan = null;
      }
    });
    inFlightFullScan = trackedPromise;
    return trackedPromise;
  }

  return runPromise;
}

/**
 * Builds a complete `WifiState` using a single `osascript` subprocess (`cached` or `full`).
 */
export async function getWifiSnapshot(
  mode: ScanMode = "full",
  ifaceOverride?: string,
  options?: ScanOptions,
): Promise<WifiState> {
  const scan = await scanCoreWlan(mode, options);
  const interfaceName = ifaceOverride
    ? assertValidInterface(ifaceOverride)
    : scan.interfaceName
      ? assertValidInterface(scan.interfaceName)
      : await getWifiInterface();

  let knownSsids = scan.knownSsids;
  let knownSsidsAvailable = scan.knownSsidsAvailable !== false;
  if (!knownSsidsAvailable && scan.powerOn) {
    try {
      knownSsids = await listKnownNetworks(interfaceName);
      knownSsidsAvailable = true;
    } catch {
      knownSsidsAvailable = false;
    }
  }

  const {
    resolvedCurrentSsid,
    hasHiddenConnectedNetwork,
    availableKnownNetworks,
    availableNetworks,
    outOfRangeKnownNetworks,
    isRedacted,
  } = buildWifiSections({ knownSsids, scan });

  const currentSecurity =
    scan.currentSecurityCode !== null ? mapCoreWlanSecurity([scan.currentSecurityCode]).security : null;

  return {
    interfaceName,
    isPowerOn: scan.powerOn,
    isAssociated: scan.isAssociated,
    currentSsid: resolvedCurrentSsid,
    currentRssi: scan.currentRssi,
    currentChannel: scan.currentChannel,
    currentSecurity,
    hasHiddenConnectedNetwork,
    isRedacted,
    hasScanResults: scan.networks.length > 0,
    knownSsidsAvailable,
    knownSsids,
    availableKnownNetworks,
    availableNetworks,
    outOfRangeKnownNetworks,
    fetchedAt: Date.now(),
  };
}

/**
 * Connects or switches to a saved or open Wi-Fi network without handling passwords.
 */
export async function connectToNetwork(iface: string, ssid: string): Promise<void> {
  const validIface = assertValidInterface(iface);
  const validSsid = assertValidSsid(ssid);
  const { stdout, stderr } = await execFileAsync(NETWORKSETUP_BIN, ["-setairportnetwork", validIface, validSsid], {
    timeout: SCAN_TIMEOUT_MS,
  });
  const errorOutput = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
  if (errorOutput.length > 0) {
    throw new Error(errorOutput);
  }
}

/**
 * Disconnects from the current Wi-Fi network without turning Wi-Fi power off,
 * using Apple's documented CoreWLAN `CWInterface.disassociate()`.
 */
export async function disconnectCurrentNetwork(): Promise<void> {
  await execFileAsync(OSASCRIPT_BIN, ["-l", "JavaScript", "-e", COREWLAN_DISASSOCIATE_JXA], {
    timeout: COMMAND_TIMEOUT_MS,
  });
}

/**
 * Removes a saved Wi-Fi network from the preferred list using macOS's native administrator prompt.
 */
export async function forgetKnownNetwork(iface: string, ssid: string): Promise<void> {
  const { script, args } = buildForgetNetworkAppleScript(iface, ssid);
  await runAppleScript(script, [...args], { timeout: 60_000 });
}

/**
 * Opens the Wi-Fi pane in macOS System Settings.
 */
export async function openWifiSettings(): Promise<void> {
  await execFileAsync(OPEN_BIN, [WIFI_SETTINGS_URL], { timeout: COMMAND_TIMEOUT_MS });
}

/**
 * Opens Privacy & Security -> Location Services in macOS System Settings.
 */
export async function openLocationSettings(): Promise<void> {
  await execFileAsync(OPEN_BIN, [LOCATION_SETTINGS_URL], { timeout: COMMAND_TIMEOUT_MS });
}

/**
 * Opens the Location Services pane in macOS System Settings.
 */
export async function openLocationServicesSettings(): Promise<void> {
  await execFileAsync(OPEN_BIN, [LOCATION_SETTINGS_URL], { timeout: COMMAND_TIMEOUT_MS });
}
