export type RemoteProtocol = "rdp" | "rustdesk" | "anydesk" | "ssh" | "vnc" | "url";
export type RustDeskUriStyle = "connection-new" | "direct";

export type DirectConnection = {
  label: string;
  protocol: RemoteProtocol;
  host?: string;
  port?: number;
  username?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
};

const blockedSchemes = new Set(["javascript:", "data:", "vbscript:", "file:"]);
export function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

const hostnameLabelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function normalizeProtocol(value: string | undefined): RemoteProtocol | undefined {
  const raw = value?.trim().toLowerCase();
  if (!raw) return undefined;
  switch (raw) {
    case "rdp":
    case "windows":
    case "mstsc":
      return "rdp";
    case "rustdesk":
    case "rd":
      return "rustdesk";
    case "anydesk":
    case "ad":
      return "anydesk";
    case "ssh":
      return "ssh";
    case "vnc":
    case "screen":
    case "screensharing":
      return "vnc";
    case "url":
    case "custom":
      return "url";
    default:
      return undefined;
  }
}

export function protocolLabel(protocol: RemoteProtocol): string {
  switch (protocol) {
    case "rdp":
      return "RDP";
    case "rustdesk":
      return "RustDesk";
    case "anydesk":
      return "AnyDesk";
    case "ssh":
      return "SSH";
    case "vnc":
      return "VNC";
    case "url":
      return "URL";
  }
}

export function normalizePort(value: string | number | undefined): number | undefined {
  if (value === undefined) return undefined;
  const raw = typeof value === "number" ? String(value) : value.trim();
  if (!raw || !/^\d{1,5}$/.test(raw)) return undefined;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  return port;
}

export function normalizeUsername(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || raw.length > 64) return undefined;
  if (hasControlChar(raw)) return undefined;
  return raw;
}

function isValidIpv4(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

function isValidIpv6(value: string): boolean {
  if (!value.includes(":") || value.includes(":::")) return false;
  if (!/^[0-9a-f:.]+$/i.test(value)) return false;
  try {
    new URL(`http://[${value}]/`);
    return true;
  } catch {
    return false;
  }
}

function isValidHostname(value: string): boolean {
  if (value.length === 0 || value.length > 253) return false;
  if (value.endsWith(".")) return false;
  const labels = value.split(".");
  if (labels.every((label) => /^\d+$/.test(label))) {
    return isValidIpv4(value);
  }
  return labels.every((label) => hostnameLabelPattern.test(label));
}

export function splitHostAndPort(value: string): { host: string; port?: number } | undefined {
  const raw = value.trim();
  if (!raw || /\s/.test(raw) || hasControlChar(raw)) return undefined;
  if (raw.startsWith("-")) return undefined;

  if (raw.startsWith("[")) {
    const end = raw.indexOf("]");
    if (end <= 1) return undefined;
    const ipv6 = raw.slice(1, end);
    if (!isValidIpv6(ipv6)) return undefined;
    const rest = raw.slice(end + 1);
    if (!rest) return { host: ipv6 };
    if (!rest.startsWith(":")) return undefined;
    const port = normalizePort(rest.slice(1));
    if (!port) return undefined;
    return { host: ipv6, port };
  }

  // Bare IPv6 has multiple colons.
  const firstColon = raw.indexOf(":");
  const lastColon = raw.lastIndexOf(":");
  if (firstColon !== -1 && firstColon !== lastColon) {
    return isValidIpv6(raw) ? { host: raw } : undefined;
  }

  if (firstColon !== -1) {
    const host = raw.slice(0, firstColon);
    const port = normalizePort(raw.slice(firstColon + 1));
    if (!port) return undefined;
    if (!isValidIpv4(host) && !isValidHostname(host)) return undefined;
    return { host, port };
  }

  if (isValidIpv4(raw) || isValidHostname(raw)) {
    return { host: raw };
  }
  return undefined;
}

export function isValidHost(value: string): boolean {
  return splitHostAndPort(value) !== undefined;
}

export function normalizeHost(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  return isValidHost(raw) ? raw : undefined;
}

const sshAliasPattern = /^[a-z0-9_](?:[a-z0-9._-]{0,251}[a-z0-9_])?$/i;

export function normalizeSshDestination(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || /\s/.test(raw) || hasControlChar(raw) || raw.startsWith("-")) return undefined;
  if (splitHostAndPort(raw)) return raw;
  if (sshAliasPattern.test(raw) && !raw.includes("..")) return raw;
  return undefined;
}

export function normalizeRustDeskTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || hasControlChar(raw)) return undefined;

  const compact = raw.replace(/\s+/g, "");
  if (/^\d{6,12}$/.test(compact)) return compact;

  return normalizeHost(raw);
}

const anydeskAliasPattern = /^[a-z0-9][a-z0-9._-]{0,63}@[a-z0-9][a-z0-9._-]{0,63}$/i;

export function normalizeAnyDeskTarget(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || hasControlChar(raw)) return undefined;

  const compact = raw.replace(/\s+/g, "");
  if (/^\d{6,12}$/.test(compact)) return compact;
  if (!/\s/.test(raw) && anydeskAliasPattern.test(raw)) return raw;

  return undefined;
}

export function normalizeCustomUrl(value: string | undefined): string | undefined {
  const raw = value?.trim();
  if (!raw || /\s/.test(raw) || hasControlChar(raw)) return undefined;
  const schemeMatch = raw.match(/^([a-z][a-z0-9+.-]*:)/i);
  if (!schemeMatch) return undefined;
  if (blockedSchemes.has(schemeMatch[1].toLowerCase())) return undefined;
  return raw;
}

export function formatHostForAuthority(host: string, port?: number): string {
  const parsed = splitHostAndPort(host);
  const bareHost = parsed ? parsed.host : host;
  const effectivePort = port ?? parsed?.port;
  const bracketed = bareHost.includes(":") ? `[${bareHost}]` : bareHost;
  return effectivePort ? `${bracketed}:${effectivePort}` : bracketed;
}

export function rustdeskLaunchTarget(target: {
  rustdeskId?: string;
  host?: string;
  port?: number;
}): string | undefined {
  const base = normalizeRustDeskTarget(target.rustdeskId ?? target.host);
  if (!base) return undefined;
  if (/^\d{6,12}$/.test(base)) return base;

  const parsed = splitHostAndPort(base);
  if (!parsed) return base;
  const port = target.port ?? parsed.port;
  return port ? formatHostForAuthority(parsed.host, port) : parsed.host;
}

export function buildRustDeskUrl(target: string, style: RustDeskUriStyle = "connection-new"): string {
  const normalized = normalizeRustDeskTarget(target);
  if (!normalized) {
    throw new Error("Invalid RustDesk target");
  }
  if (style === "direct") return `rustdesk://${normalized}`;
  return `rustdesk://connection/new/${normalized}`;
}

export function buildAnyDeskUrl(target: string): string {
  const normalized = normalizeAnyDeskTarget(target);
  if (!normalized) {
    throw new Error("Invalid AnyDesk ID or alias");
  }
  return `anydesk:${normalized}`;
}

function parseSshDestination(host: string): { host: string; port?: number } {
  const destination = normalizeSshDestination(host);
  if (!destination) throw new Error("Invalid SSH host");
  return splitHostAndPort(destination) ?? { host: destination };
}

export function buildSshUrl(host: string, options: { username?: string; port?: number } = {}): string {
  const parsed = parseSshDestination(host);
  const username = options.username ? normalizeUsername(options.username) : undefined;
  if (options.username && !username) throw new Error("Invalid SSH username");
  const auth = username ? `${encodeURIComponent(username)}@` : "";
  return `ssh://${auth}${formatHostForAuthority(parsed.host, options.port ?? parsed.port)}`;
}

export function buildSshCommand(host: string, options: { username?: string; port?: number } = {}): string | undefined {
  const parsed = parseSshDestination(host);
  const username = options.username ? normalizeUsername(options.username) : undefined;
  if (options.username && (!username || !/^[a-z0-9_][a-z0-9_.-]*$/i.test(username))) {
    return undefined;
  }
  const effectivePort = options.port ?? parsed.port;
  const target = username ? `${username}@${parsed.host}` : parsed.host;
  return effectivePort ? `ssh -p ${effectivePort} ${target}` : `ssh ${target}`;
}

export function buildVncUrl(host: string, options: { username?: string; port?: number } = {}): string {
  const parsed = splitHostAndPort(host);
  if (!parsed) throw new Error("Invalid VNC host");
  const username = options.username ? normalizeUsername(options.username) : undefined;
  if (options.username && !username) throw new Error("Invalid VNC username");
  const auth = username ? `${encodeURIComponent(username)}@` : "";
  return `vnc://${auth}${formatHostForAuthority(parsed.host, options.port ?? parsed.port)}`;
}

export function buildRdpFileContent(options: { host: string; port?: number; username?: string }): string {
  const parsed = splitHostAndPort(options.host);
  if (!parsed) throw new Error("Invalid RDP host");

  const effectivePort = options.port !== undefined ? normalizePort(options.port) : parsed.port;
  if (options.port !== undefined && !effectivePort) {
    throw new Error("Invalid RDP port");
  }

  let username: string | undefined;
  if (options.username !== undefined && options.username !== "") {
    username = normalizeUsername(options.username);
    if (!username) throw new Error("Invalid RDP username");
  }

  const lines = [
    `full address:s:${formatHostForAuthority(parsed.host, effectivePort)}`,
    ...(username ? [`username:s:${username}`] : []),
    "prompt for credentials:i:1",
    "audiomode:i:0",
    "redirectclipboard:i:1",
  ];
  return lines.join("\r\n") + "\r\n";
}

export function parseRdpFileContent(content: string): {
  host?: string;
  port?: number;
  username?: string;
} {
  let host: string | undefined;
  let port: number | undefined;
  let username: string | undefined;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const lower = line.toLowerCase();
    if (lower.startsWith("full address:s:")) {
      const value = line.slice("full address:s:".length).trim();
      const parsed = splitHostAndPort(value);
      if (parsed) {
        host = parsed.host;
        port = parsed.port ?? port;
      }
    } else if (lower.startsWith("server port:i:")) {
      const parsedPort = normalizePort(line.slice("server port:i:".length).trim());
      if (parsedPort && port === undefined) {
        port = parsedPort;
      }
    } else if (lower.startsWith("username:s:")) {
      const value = line.slice("username:s:".length).trim();
      username = normalizeUsername(value);
    }
  }

  return {
    ...(host ? { host } : {}),
    ...(port ? { port } : {}),
    ...(username ? { username } : {}),
  };
}

function parseAuthorityUrl(raw: string):
  | {
      host: string;
      port?: number;
      username?: string;
    }
  | undefined {
  try {
    const url = new URL(raw);
    if (!url.hostname) return undefined;
    const hostname =
      url.hostname.startsWith("[") && url.hostname.endsWith("]") ? url.hostname.slice(1, -1) : url.hostname;
    if (url.protocol === "ssh:" ? !normalizeSshDestination(hostname) : !isValidHost(hostname)) return undefined;
    const port = url.port ? normalizePort(url.port) : undefined;
    if (url.port && !port) return undefined;
    const username = url.username ? normalizeUsername(decodeURIComponent(url.username)) : undefined;
    return {
      host: hostname,
      ...(port ? { port } : {}),
      ...(username ? { username } : {}),
    };
  } catch {
    return undefined;
  }
}

export function detectDirectQuery(
  query: string | undefined,
  protocolOverride?: RemoteProtocol,
): DirectConnection | undefined {
  const raw = query?.trim();
  if (!raw || hasControlChar(raw)) return undefined;

  // Numeric phone links resemble host:port pairs when no protocol was selected.
  const phoneLink = /^(?:tel|sms|callto|facetime|facetime-audio):\d+$/i.test(raw);
  if (protocolOverride === "url" || (!protocolOverride && phoneLink)) {
    const customUrl = normalizeCustomUrl(raw);
    if (!customUrl) return undefined;
    return {
      label: customUrl,
      protocol: "url",
      customUrl,
    };
  }

  const rustdeskMatch = raw.match(/^rustdesk:\/\/(?:connection\/new\/)?([^/?#]+)/i);
  if (rustdeskMatch) {
    const target = normalizeRustDeskTarget(rustdeskMatch[1]);
    if (!target) return undefined;
    return {
      label: target,
      protocol: protocolOverride ?? "rustdesk",
      rustdeskId: target,
      host: normalizeHost(target),
    };
  }

  const anydeskMatch = raw.match(/^anydesk:(?:\/\/)?([^/?#]+)/i);
  if (anydeskMatch) {
    const target = normalizeAnyDeskTarget(anydeskMatch[1]);
    if (!target) return undefined;
    return {
      label: target,
      protocol: protocolOverride ?? "anydesk",
      anydeskId: target,
    };
  }

  if (/^ssh:\/\//i.test(raw)) {
    const parsed = parseAuthorityUrl(raw);
    if (!parsed) return undefined;
    return {
      label: parsed.username ? `${parsed.username}@${parsed.host}` : parsed.host,
      protocol: "ssh",
      ...parsed,
    };
  }

  if (/^vnc:\/\//i.test(raw)) {
    const parsed = parseAuthorityUrl(raw);
    if (!parsed) return undefined;
    return {
      label: parsed.host,
      protocol: protocolOverride ?? "vnc",
      ...parsed,
    };
  }

  if (protocolOverride === "anydesk") {
    const target = normalizeAnyDeskTarget(raw);
    if (!target) return undefined;
    return {
      label: target,
      protocol: "anydesk",
      anydeskId: target,
    };
  }

  // user@host[:port] syntax defaults to SSH unless overridden.
  // Skip values that already have a URL scheme, such as sftp://alex@server.
  const atIndex = raw.indexOf("@");
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw) && atIndex > 0 && raw.indexOf("@", atIndex + 1) === -1) {
    const username = normalizeUsername(raw.slice(0, atIndex));
    const parsed = splitHostAndPort(raw.slice(atIndex + 1));
    if (username && parsed) {
      return {
        label: `${username}@${parsed.host}`,
        protocol: protocolOverride ?? "ssh",
        username,
        ...parsed,
      };
    }
  }

  if (protocolOverride === "rustdesk") {
    const target = normalizeRustDeskTarget(raw);
    if (!target) return undefined;
    return {
      label: target,
      protocol: "rustdesk",
      rustdeskId: target,
      host: normalizeHost(target),
    };
  }

  // Host:port must be parsed before generic URI schemes. Otherwise
  // workstation.local:3390 is treated as a custom URL and loses its host.
  const parsedHost = splitHostAndPort(raw);
  if (parsedHost) {
    if (!protocolOverride) return undefined;
    return {
      label: parsedHost.host,
      protocol: protocolOverride,
      ...parsedHost,
    };
  }

  // An out-of-range port must not turn a hostname into an application scheme.
  if (/^[a-z0-9.-]+:\d+$/i.test(raw)) return undefined;

  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    const customUrl = normalizeCustomUrl(raw);
    if (!customUrl) return undefined;
    return {
      label: customUrl,
      protocol: "url",
      customUrl,
    };
  }

  return undefined;
}
