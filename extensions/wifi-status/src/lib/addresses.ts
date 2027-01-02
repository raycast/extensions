import type { ChartKeys } from "./calm";
import { onWifi, wifiUnavailable, type FixId } from "./diagnose";
import { mdText, shortProvider, type ChartWriter } from "./model";
import { isIpv4, isIpv6 } from "./parse/ifconfig";
import type { AddressReading, Readings } from "./types";
import { factsSvgs, type Fact, type NodeKind } from "./visual";

/**
 * Addresses (Julian, 2 Dec 2026): every address of this connection in one place, each one to copy. Local
 * readings only; nothing here goes into the report, the AI tools or Raycast's cache (README, Privacy).
 */

export type AddressGroup = "Wi-Fi" | "This Mac" | "Network" | "Internet";

export type AddressId =
  | "wifi-name"
  | "access-point"
  | "local-ipv4"
  | "local-ipv6"
  | "port"
  | "mac"
  | "hostname"
  | "computer-name"
  | "router"
  | "dns"
  | "public-ipv4"
  | "public-ipv6"
  | "provider"
  | "tailscale-ipv4"
  | "tailscale-ipv6";

export interface AddressRow {
  id: AddressId;
  group: AddressGroup;
  label: string;
  /** What is shown; "–" while unknown, "Hidden" for a name macOS keeps back without Location. */
  shown: string;
  /** What a copy puts on the clipboard; null when there is nothing to copy (unknown or hidden). */
  copy: string | null;
  /** Hidden by macOS until Location is allowed: the row offers Show Network Name instead of a copy. */
  hidden?: boolean;
}

export interface AddressesModel {
  groups: { title: AddressGroup; rows: AddressRow[] }[];
  rows: AddressRow[];
  /** "Label: value" lines of every known value, for Copy All. */
  copyAll: string;
  wifiName: string | null;
  localIp: string | null;
  publicIp: string | null;
  /** The fix that shows a hidden network name, or null when the name isn't hidden. */
  nameFix: FixId | null;
  /** The list row's subtitle: the local IPv4, else the public IPv4. */
  subtitle: string;
}

const ADDRESS_GROUPS: AddressGroup[] = ["Wi-Fi", "This Mac", "Network", "Internet"];

const GROUP_ICON: Record<AddressGroup, NodeKind> = {
  "Wi-Fi": "wifi",
  "This Mac": "mac",
  Network: "router",
  Internet: "internet",
};

/** The hint under the picture. */
export const ADDRESSES_HINT = "Press Enter to pick one to copy, or ⌘⇧C to copy all.";

const UNKNOWN = "–";

/**
 * Builds the rows from the live readings (network name, access point, router, public IP, IPv6) and the
 * addresses read on selection (`a`, null until the first read). Required rows show "–" while unknown;
 * optional ones (IPv6, Tailscale, access point) are left out when there is nothing to show.
 */
export function buildAddresses(r: Readings, a: AddressReading | null): AddressesModel {
  const rows: AddressRow[] = [];
  const add = (
    id: AddressId,
    group: AddressGroup,
    label: string,
    value: string | null | undefined,
    opts: { optional?: boolean } = {},
  ) => {
    const v = value?.trim() || null;
    if (!v && opts.optional) return;
    rows.push({ id, group, label, shown: v ?? UNKNOWN, copy: v });
  };

  // Wi-Fi: only while Wi-Fi carries the traffic (on a cable there is no network name or access point to give).
  const wifi = onWifi(r) || wifiUnavailable(r);
  const ssid = r.names?.ssid ?? r.wifi?.ssid ?? null;
  const bssid = r.names?.bssid ?? r.wifi?.bssid ?? null;
  // macOS hides the names until Location is allowed for the helper: say "Hidden" and offer Show Network Name.
  const hidden = wifi && !ssid && r.names?.authorization !== "authorized";
  if (wifi) {
    if (hidden)
      rows.push({ id: "wifi-name", group: "Wi-Fi", label: "Wi-Fi name", shown: "Hidden", copy: null, hidden: true });
    else add("wifi-name", "Wi-Fi", "Wi-Fi name", ssid);
    if (hidden && !bssid)
      rows.push({
        id: "access-point",
        group: "Wi-Fi",
        label: "Access point",
        shown: "Hidden",
        copy: null,
        hidden: true,
      });
    else add("access-point", "Wi-Fi", "Access point", bssid?.toLowerCase(), { optional: true });
  }

  const port = a?.port ?? r.route.physical ?? r.route.interface ?? null;
  add("local-ipv4", "This Mac", "Local IPv4", a?.localIpv4);
  add("local-ipv6", "This Mac", "Local IPv6", a?.localIpv6, { optional: true });
  add("port", "This Mac", "Network port", port);
  add("mac", "This Mac", "MAC address", a?.mac);
  add("hostname", "This Mac", "Hostname", a?.localHostName ? `${a.localHostName}.local` : null);
  add("computer-name", "This Mac", "Computer name", a?.computerName);

  add("router", "Network", "Router", r.route.gateway);
  const dns = a?.dnsServers.length ? a.dnsServers : r.dns?.source.server ? [r.dns.source.server] : [];
  add("dns", "Network", dns.length > 1 ? "DNS servers" : "DNS server", dns.join(", "));

  const v4 = r.publicIp?.ip;
  add("public-ipv4", "Internet", "Public IPv4", isIpv4(v4) ? v4 : null);
  add("public-ipv6", "Internet", "Public IPv6", isIpv6(r.ipv6?.ip) ? r.ipv6?.ip : null, { optional: true });
  add("provider", "Internet", "Provider", shortProvider(r.publicIp?.provider) ?? r.publicIp?.provider);
  add("tailscale-ipv4", "Internet", "Tailscale IPv4", a?.tailscale?.ipv4, { optional: true });
  add("tailscale-ipv6", "Internet", "Tailscale IPv6", a?.tailscale?.ipv6, { optional: true });

  const groups = ADDRESS_GROUPS.map((title) => ({ title, rows: rows.filter((x) => x.group === title) })).filter(
    (g) => g.rows.length,
  );
  const value = (id: AddressId) => rows.find((x) => x.id === id)?.copy ?? null;
  const localIp = value("local-ipv4");
  return {
    groups,
    rows,
    copyAll: copyAllText(rows),
    wifiName: value("wifi-name"),
    localIp,
    publicIp: value("public-ipv4"),
    nameFix: hidden ? (r.names?.authorization === "denied" ? "open-location-settings" : "grant-location") : null,
    subtitle: localIp ?? value("public-ipv4") ?? "",
  };
}

/** Copy All: one "Label: value" line per known value, in the picture's order (unknown and hidden left out). */
export function copyAllText(rows: AddressRow[]): string {
  return rows
    .filter((x) => x.copy !== null)
    .map((x) => `${x.label}: ${x.copy}`)
    .join("\n");
}

/**
 * The pane: one facts picture per group in the tile language (mono labels, sans values, hairlines,
 * transparent, wrapped, at most 400 px per image), then the one-line hint. No metadata table.
 */
export function addressesMarkdown(m: AddressesModel, chart: ChartWriter, reading: boolean): string {
  const images = m.groups.flatMap((g) => {
    const facts: Fact[] = g.rows.map((x) => ({ label: x.label, value: x.shown }));
    // Any changed value rebuilds at once (addresses change rarely; a stale one would be copied wrong).
    const keys: ChartKeys = { coarse: JSON.stringify(facts), fine: "" };
    const slug = g.title.toLowerCase().replace(/[^a-z]+/g, "-");
    return factsSvgs(g.title, facts, undefined, undefined, GROUP_ICON[g.title]).map(
      (svg, i) =>
        `![${mdText(`${g.title}: ${facts.map((f) => `${f.label} ${f.value}`).join(", ")}`)}](${chart(`addresses-${slug}-${i + 1}`, svg, keys)})`,
    );
  });
  return [...images, reading ? "Reading this Mac's addresses…" : ADDRESSES_HINT].join("\n\n");
}
