import { Color, Icon, Image } from "@raycast/api";
import { ApiRecord, Device, Service, ServiceHost, isIPv4 } from "../types";

/**
 * Leading icon for an online/offline state: green filled dot vs grey hollow
 * ring — same visual language across widgets, lists and the menu bar.
 */
export function statusIcon(online: boolean): Image.ImageLike {
  return online
    ? { source: Icon.CircleFilled, tintColor: Color.Green }
    : { source: Icon.Circle, tintColor: Color.SecondaryText };
}

/**
 * N21: leading icon for the resolved "this machine" device. Keeps statusIcon's
 * connected-state semantics (green filled disc = online, grey hollow ring =
 * offline) and adds a monitor silhouette inside, so self is distinguishable by
 * shape while state stays readable. Custom 32px assets (scripts/make-icons.mjs),
 * same runtime-asset pattern as the menubar PNGs.
 */
export function selfStatusIcon(online: boolean): Image.ImageLike {
  return online ? "self-online.png" : "self-offline.png";
}

/** "5m ago" style relative time; returns undefined for missing/future dates. */
export function relTime(iso?: string): string | undefined {
  if (!iso) return undefined;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return undefined;
  const diff = Date.now() - t;
  if (diff < 0 || Number.isNaN(diff)) return undefined;
  const s = Math.floor(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** State label honest about the API data source (NFR-3). */
export function deviceStateLabel(d: Device): string {
  if (d.online) return "Online (API)";
  const seen = relTime(d.lastSeen);
  return seen ? `Last seen ${seen}` : "Offline / never seen";
}

export function deviceSubtitle(d: Device): string {
  const bits = [deviceStateLabel(d)];
  if (d.os) bits.push(d.os);
  if (d.ipv4) bits.push(d.ipv4);
  return bits.join(" · ");
}

/**
 * Browser URL for a service host. Mirrors the official services.tsx logic:
 * web service → protocol from tls flag + web hostname/port; non-web types
 * without common web ports get no URL.
 */
export function serviceUrl(svc: Service, host?: ServiceHost): string | undefined {
  const h = host ?? svc.hosts[0];
  if (!h) return undefined;
  if (h.webHostname) {
    const proto = h.webTls === false ? "http" : "https";
    const port = h.webPort && ![80, 443].includes(h.webPort) ? `:${h.webPort}` : "";
    return `${proto}://${h.webHostname}${port}`;
  }
  if (h.type && !["http", "https"].includes(h.type)) return undefined;
  if (h.ports.includes(443)) return `https://${firstAddress(svc, h)}`;
  if (h.ports.includes(80)) return `http://${firstAddress(svc, h)}`;
  return undefined;
}

function firstAddress(svc: Service, h: ServiceHost): string {
  return h.addresses[0] ?? svc.resourceName;
}

/**
 * Short display label for a device. Verified reality (CLAUDE.md Ground truth):
 * API `name` is the FQDN (`host.tailnet.ts.net`) while `hostname` may be a
 * uniform custom value — the FQDN's first label is the human-meaningful name.
 */
export function deviceLabel(d: Device): string {
  const n = d.name || d.hostname;
  if (!n) return d.id;
  return n.includes(".") ? n.split(".")[0] : n;
}

/** MagicDNS name (COMPARISON A3): API `name` is already the FQDN on modern tailnets; derive only as fallback. */
export function magicDnsName(d: Device, dnsRoot?: string, tailnetFallback?: string): string | undefined {
  if (d.name && d.name.includes(".")) return d.name;
  const host = d.hostname || d.name;
  if (!host) return undefined;
  const root =
    dnsRoot ??
    (tailnetFallback
      ? tailnetFallback.includes(".ts.net")
        ? tailnetFallback
        : `${tailnetFallback}.ts.net`
      : undefined);
  return root ? `${host}.${root}` : undefined;
}

export function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 10)}…` : id;
}

export function primaryIp(d: Device): string | undefined {
  return d.ipv4 ?? d.ips.find(isIPv4) ?? d.ips[0];
}

/** Online first, freshest LastSeen first, then name (parity with official sorting). */
export function sortDevices(devices: Device[]): Device[] {
  return [...devices].sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    const la = a.lastSeen ? new Date(a.lastSeen).getTime() : 0;
    const lb = b.lastSeen ? new Date(b.lastSeen).getTime() : 0;
    if (lb !== la) return lb - la;
    return (a.hostname || a.name).localeCompare(b.hostname || b.name);
  });
}

/** Best-effort list-row label for an open API record (webhook/oauth-app/invite —
 * item shapes unverified). Only a display hint; the pushed detail renders every
 * raw field honestly via recordMarkdown, so no guessed semantics are asserted. */
export function recordLabel(rec: ApiRecord): string {
  for (const k of ["name", "displayName", "endpointUrl", "url", "description"]) {
    const v = rec[k];
    if (typeof v === "string" && v) return v;
  }
  return rec.id ? shortId(rec.id) : "(record)";
}

/** Honest KV markdown for an open API record: render the raw fields as-is. */
export function recordMarkdown(title: string, rec: Record<string, unknown>): string {
  const rows = Object.entries(rec)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `- **${k}**: ${typeof v === "object" ? `\`${JSON.stringify(v)}\`` : String(v)}`);
  return [`# ${title}`, "", ...(rows.length ? rows : ["_No fields returned._"])].join("\n");
}
