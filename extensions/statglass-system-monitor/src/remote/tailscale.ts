// Reads `tailscale status --json` and the approval link ssh prints for Tailscale's extra check. Pure.

export type TailscalePeer = {
  name: string;
  dnsName?: string;
  ip?: string;
  os?: string;
  online: boolean;
  tailscaleSsh: boolean;
};

export function parseTailscaleStatus(json: string): TailscalePeer[] {
  try {
    const data = JSON.parse(json);
    if (data?.BackendState !== "Running" || !data.Peer || typeof data.Peer !== "object") return [];
    return Object.values(data.Peer as Record<string, unknown>).flatMap((peer) => {
      if (!peer || typeof peer !== "object") return [];
      const raw = peer as Record<string, unknown>;
      const os = typeof raw.OS === "string" ? raw.OS : undefined;
      if (os && /^(ios|android|tvos)$/i.test(os)) return [];
      const dnsName = typeof raw.DNSName === "string" ? raw.DNSName.replace(/\.$/, "") : undefined;
      const hostName = typeof raw.HostName === "string" ? raw.HostName : undefined;
      const name = dnsName?.split(".")[0] || hostName;
      if (!name) return [];
      const ips: unknown[] = Array.isArray(raw.TailscaleIPs) ? raw.TailscaleIPs : [];
      const ip = ips.find((v): v is string => typeof v === "string" && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(v));
      return [
        {
          name,
          dnsName,
          ip,
          os,
          online: raw.Online === true,
          tailscaleSsh: Array.isArray(raw.sshHostKeys) && raw.sshHostKeys.length > 0,
        },
      ];
    });
  } catch {
    return [];
  }
}

/** Accepts only Tailscale's own address, because this link is opened in the browser. */
export function tailscaleCheckUrl(stderr: string): string | undefined {
  const match = /https:\/\/login\.tailscale\.com\/a\/[A-Za-z0-9_-]+/.exec(stderr);
  return match?.[0];
}

/** How this Mac reaches a peer right now. Tailscale picks the path itself, and it changes as networks do. */
export type TailscalePath =
  | { kind: "direct"; address: string }
  | { kind: "relay"; region: string }
  | { kind: "peer-relay" }
  | { kind: "idle" }
  | { kind: "offline" };

export type TailscaleNode = {
  name: string;
  dnsName?: string;
  ips: string[];
  path: TailscalePath;
  /** Milliseconds since 1970. Left out when the key never expires. */
  keyExpiry?: number;
};

export type TailscaleState = { self?: TailscaleNode; peers: TailscaleNode[] };

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

function node(raw: Record<string, unknown>, self: boolean): TailscaleNode | undefined {
  const dnsName = str(raw.DNSName)?.replace(/\.$/, "");
  const name = dnsName?.split(".")[0] || str(raw.HostName);
  if (!name) return undefined;
  const ips = (Array.isArray(raw.TailscaleIPs) ? raw.TailscaleIPs : []).filter(
    (v): v is string => typeof v === "string",
  );
  const expiry = Date.parse(str(raw.KeyExpiry) ?? "");
  // Field names from `tailscale status --json` (1.102). Tailscale may rename them, so each one is optional.
  const direct = str(raw.CurAddr);
  const relay = str(raw.Relay);
  const path: TailscalePath = self
    ? { kind: "idle" }
    : raw.Online === false
      ? { kind: "offline" }
      : raw.Active !== true
        ? { kind: "idle" }
        : direct
          ? { kind: "direct", address: direct }
          : str(raw.PeerRelay)
            ? { kind: "peer-relay" }
            : relay
              ? { kind: "relay", region: relay }
              : { kind: "idle" };
  return { name, dnsName, ips, path, ...(Number.isFinite(expiry) ? { keyExpiry: expiry } : {}) };
}

export function parseTailscaleState(json: string): TailscaleState | undefined {
  try {
    const data = JSON.parse(json);
    if (data?.BackendState !== "Running") return undefined;
    const peers = Object.values((data.Peer ?? {}) as Record<string, unknown>).flatMap((p) =>
      p && typeof p === "object" ? (node(p as Record<string, unknown>, false) ?? []) : [],
    );
    const self = data.Self && typeof data.Self === "object" ? node(data.Self, true) : undefined;
    return { self, peers };
  } catch {
    return undefined;
  }
}

/** The peer a saved machine is, by its Tailscale name, its address, or where its SSH alias points. */
export function findPeer(state: TailscaleState | undefined, names: (string | undefined)[]): TailscaleNode | undefined {
  const wanted = new Set(names.filter((n): n is string => !!n).map((n) => n.toLowerCase().replace(/\.$/, "")));
  return state?.peers.find(
    (p) =>
      wanted.has(p.name.toLowerCase()) ||
      (p.dnsName !== undefined && wanted.has(p.dnsName.toLowerCase())) ||
      p.ips.some((ip) => wanted.has(ip.toLowerCase())),
  );
}

export function pathText(p: TailscalePath): string {
  switch (p.kind) {
    case "direct":
      return `Direct, ${p.address}`;
    case "relay":
      return `Relayed via ${p.region.toUpperCase()}`;
    case "peer-relay":
      return "Via peer relay";
    case "idle":
      return "Idle";
    case "offline":
      return "Offline";
  }
}

const DAY = 86_400_000;
/** Keys expire after 180 days by default, and the machine then drops off the tailnet until someone logs in again. */
export const EXPIRY_WARN_DAYS = 14;

export function expiryLevel(expiry: number | undefined, now: number): "normal" | "high" | "critical" {
  if (expiry === undefined) return "normal";
  return expiry <= now ? "critical" : expiry - now <= EXPIRY_WARN_DAYS * DAY ? "high" : "normal";
}

export function expiryText(expiry: number | undefined, now: number): string {
  if (expiry === undefined) return "Never";
  const days = Math.round((expiry - now) / DAY);
  const date = new Date(expiry).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  if (expiry <= now) return `Expired ${date}`;
  if (days < 1) return "Today";
  if (days < 60) return `In ${days} ${days === 1 ? "day" : "days"}, ${date}`;
  return `In ${Math.round(days / 30)} months, ${date}`;
}

/** A short warning for a list, or nothing when the key has long to go. */
export function expiryWarning(expiry: number | undefined, now: number): string | undefined {
  if (expiryLevel(expiry, now) === "normal") return undefined;
  const days = Math.ceil((expiry! - now) / DAY);
  return expiry! <= now ? "Key expired" : `Key expires in ${days}d`;
}
