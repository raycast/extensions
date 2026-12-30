import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { constants, link, open, unlink, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { promisify, TextDecoder } from "node:util";
import type { Report } from "./status";

const run = promisify(execFile);
const tool = "/usr/sbin/networksetup";
const plutilTool = "/usr/bin/plutil";
const preferencesPlistPath = "/Library/Preferences/SystemConfiguration/preferences.plist";
const routeTool = "/sbin/route";
const ifconfigTool = "/sbin/ifconfig";
const safeEnv = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin", LC_ALL: "C" };
const inspect = async (...args: string[]) =>
  (await run(tool, args, { timeout: 2500, maxBuffer: 262144, env: safeEnv })).stdout;
export const networksetupHeader = "An asterisk (*) denotes that a network service is disabled.";
export const tunnelResolvers = ["10.2.0.1", "2a07:b944::2:1"] as const;
const hex64 = /^[a-f0-9]{64}$/;
const maxRecordBytes = 4096;
const maxPlistBytes = 8 * 1024 * 1024;
const maxPlistDepth = 64;
const maxSystemBuffer = 2 * 1024 * 1024;
const dnsQueryConcurrency = 6;
const bplistMagic = Buffer.from("bplist", "ascii");
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
export const repairWindowMs = 60 * 60_000;
const tunnelInterfaceName = /^(?:utun|tun|tap|ipsec|ppp|wg|gpd|feth|gif|stf|zt)[0-9]*$/i;
const interfaceName = /^[a-zA-Z0-9_.-]+$/;
const noRouteMessage = /^route:\s+writing to routing socket:\s+not in table$/;

export type TunnelDNSState = "clear" | "active" | "unknown";
type CommandResult = { stdout: string; stderr: string };
export type SystemCommand = (file: string, args: string[]) => Promise<CommandResult>;
export const runSystem: SystemCommand = (file, args) =>
  run(file, args, { timeout: 2500, maxBuffer: maxSystemBuffer, env: safeEnv });

function parseIPv6(address: string): number[] | undefined {
  if (isIP(address) !== 6) return;
  let normalized = address.toLowerCase();
  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    const ipv4 = normalized.slice(lastColon + 1);
    if (isIP(ipv4) !== 4) return;
    const octets = ipv4.split(".").map(Number);
    normalized = `${normalized.slice(0, lastColon)}:${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
  }
  const halves = normalized.split("::");
  if (halves.length > 2) return;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 ? missing !== 0 : missing < 1) return;
  const parts = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (parts.length !== 8 || !parts.every((part) => /^[0-9a-f]{1,4}$/.test(part))) return;
  return parts.map((part) => Number.parseInt(part, 16));
}

const protonResolverIPv6 = parseIPv6(tunnelResolvers[1])!;
const sameIPv6 = (a: number[], b: number[]) => a.length === 8 && b.length === 8 && a.every((v, i) => v === b[i]);

function isProtonTunnelIPv4(address: string) {
  if (isIP(address) !== 4) return false;
  const octets = address.split(".").map(Number);
  return octets[0] === 10 && octets[1] === 2 && octets[2] === 0;
}

function isProtonTunnelIPv6(groups: number[]) {
  return groups[0] === 0x2a07 && groups[1] === 0xb944;
}

type InterfaceInfo = {
  flags: Set<string>;
  tunnel: boolean;
  ipv4: string[];
  ipv6: number[][];
};

function parseIfconfig(output: string): Map<string, InterfaceInfo> | undefined {
  const lines = output.replace(/\r?\n$/, "").split(/\r?\n/);
  const interfaces = new Map<string, InterfaceInfo>();
  let current: InterfaceInfo | undefined;
  for (const line of lines) {
    if (!line) continue;
    if (!/^\s/.test(line)) {
      const header = line.match(/^([a-zA-Z0-9_.-]+):\s+flags=[0-9a-fA-F]+<([^>]*)>(?:\s|$)/);
      if (!header || interfaces.has(header[1])) return;
      const name = header[1];
      const flags = new Set(header[2].split(",").filter(Boolean));
      current = {
        flags,
        tunnel: flags.has("POINTOPOINT") || tunnelInterfaceName.test(name),
        ipv4: [],
        ipv6: [],
      };
      interfaces.set(name, current);
      continue;
    }
    if (!current) return;
    if (/^\s+inet\s+/.test(line)) {
      const match = line.match(/^\s+inet\s+(\S+)(?:\s+-->\s+(\S+))?\s+netmask\b/);
      if (!match) return;
      for (const value of [match[1], match[2]]) {
        if (!value) continue;
        if (isIP(value) !== 4) return;
        current.ipv4.push(value);
      }
    } else if (/^\s+inet6\s+/.test(line)) {
      const match = line.match(/^\s+inet6\s+(\S+)(?:\s+-->\s+(\S+))?\s+prefixlen\b/);
      if (!match) return;
      for (const value of [match[1], match[2]]) {
        if (!value) continue;
        const bare = value.replace(/%[a-zA-Z0-9_.-]+$/, "");
        const parsed = parseIPv6(bare);
        if (!parsed) return;
        current.ipv6.push(parsed);
      }
    }
  }
  return interfaces.size ? interfaces : undefined;
}

type RouteLookup = { kind: "none" } | { kind: "route"; iface: string } | { kind: "unknown" };

function parseRouteOutput(stdout: string, stderr: string, family: 4 | 6, address: string): RouteLookup {
  const out = stdout.trim();
  const err = stderr.trim();
  if (!out) return noRouteMessage.test(err) ? { kind: "none" } : { kind: "unknown" };
  if (err) return { kind: "unknown" };
  const fields = new Map<string, string>();
  for (const line of out.split(/\r?\n/)) {
    const match = line.match(/^\s*([a-z ]+):\s*(\S.*)$/i);
    if (match) fields.set(match[1].trim().toLowerCase(), match[2].trim());
  }
  const routeTo = fields.get("route to");
  const iface = fields.get("interface");
  const rawFlags = fields.get("flags");
  if (!routeTo || !iface || !interfaceName.test(iface) || !rawFlags) return { kind: "unknown" };
  if (family === 4) {
    if (routeTo !== address) return { kind: "unknown" };
  } else {
    const actual = parseIPv6(routeTo);
    const expected = parseIPv6(address);
    if (!actual || !expected || !sameIPv6(actual, expected)) return { kind: "unknown" };
  }
  const flagMatch = rawFlags.match(/^<([^>]+)>$/);
  if (!flagMatch) return { kind: "unknown" };
  const flags = new Set(flagMatch[1].split(",").filter(Boolean));
  if (!flags.has("UP") || flags.has("BLACKHOLE") || flags.has("REJECT")) return { kind: "unknown" };
  return { kind: "route", iface };
}

async function queryRoute(query: SystemCommand, family: 4 | 6, address: string): Promise<RouteLookup> {
  try {
    const { stdout, stderr } = await query(routeTool, ["-n", "get", family === 6 ? "-inet6" : "-inet", address]);
    return parseRouteOutput(stdout, stderr, family, address);
  } catch (error) {
    const failure = error as {
      code?: number | string;
      killed?: boolean;
      signal?: string;
      stdout?: string;
      stderr?: string;
    };
    if (
      !failure.killed &&
      !failure.signal &&
      (failure.code === 0 || failure.code === 1) &&
      typeof failure.stdout === "string" &&
      typeof failure.stderr === "string" &&
      !failure.stdout.trim() &&
      noRouteMessage.test(failure.stderr.trim())
    )
      return { kind: "none" };
    return { kind: "unknown" };
  }
}

async function queryInterfaces(query: SystemCommand): Promise<Map<string, InterfaceInfo> | undefined> {
  try {
    const { stdout, stderr } = await query(ifconfigTool, ["-u"]);
    if (stderr.trim()) return;
    return parseIfconfig(stdout);
  } catch {
    return;
  }
}

// Check passively whether any active tunnel routes or carries Proton's DNS addresses.
// Fail closed ("unknown") on errors, timeouts, or unparseable output; an absent route is not an error.
export async function checkResolverTunnel(query: SystemCommand = runSystem): Promise<TunnelDNSState> {
  const [route4, route6, interfaces] = await Promise.all([
    queryRoute(query, 4, tunnelResolvers[0]),
    queryRoute(query, 6, tunnelResolvers[1]),
    queryInterfaces(query),
  ]);
  for (const route of [route4, route6]) {
    if (route.kind === "route" && tunnelInterfaceName.test(route.iface)) return "active";
  }
  if (!interfaces) return "unknown";
  for (const info of interfaces.values()) {
    if (!info.flags.has("UP")) continue;
    if (info.tunnel) {
      if (info.ipv4.some(isProtonTunnelIPv4) || info.ipv6.some(isProtonTunnelIPv6)) return "active";
    } else if (info.flags.has("LOOPBACK")) {
      if (info.ipv4.includes(tunnelResolvers[0]) || info.ipv6.some((addr) => sameIPv6(addr, protonResolverIPv6)))
        return "active";
    }
  }
  let uncertain = route4.kind === "unknown" || route6.kind === "unknown";
  for (const route of [route4, route6]) {
    if (route.kind !== "route") continue;
    const info = interfaces.get(route.iface);
    if (!info || !info.flags.has("UP")) {
      uncertain = true;
      continue;
    }
    if (info.tunnel) return "active";
    if (info.flags.has("LOOPBACK")) uncertain = true;
  }
  return uncertain ? "unknown" : "clear";
}

type Service = { name: string; disabled: boolean; servers: string[] };
type Snapshot = Service[] | undefined;
type PlistDict = { [key: string]: unknown };
const digest = (services: Service[]) => createHash("sha256").update(JSON.stringify(services)).digest("hex");
const hasTunnel = ({ servers }: Service) => tunnelResolvers.some((address) => servers.includes(address));
const protonOnly = ({ servers }: Service) =>
  (servers.length === 1 && tunnelResolvers.some((address) => address === servers[0])) ||
  (servers.length === 2 && tunnelResolvers.every((address) => servers.includes(address)));
const validServiceName = (name: unknown): name is string =>
  typeof name === "string" && Boolean(name) && name === name.trim() && !/^[-*]|[\p{Cc}\p{Cf}]/u.test(name);

const xmlEntities: { [key: string]: string } = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function isXmlSpace(code: number) {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function isValidXmlCodePoint(code: number) {
  return (
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0d ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  );
}

function decodeXmlEntities(text: string): string | undefined {
  if (!text.includes("&")) return text;
  let invalid = false;
  const decoded = text.replace(/&(?:#x([0-9a-fA-F]+)|#([0-9]+)|(amp|lt|gt|quot|apos));|&/g, (_, hex, dec, named) => {
    if (named) return xmlEntities[named];
    const digits = hex ?? dec;
    if (!digits) {
      invalid = true;
      return "";
    }
    const code = Number.parseInt(digits, hex ? 16 : 10);
    if (!Number.isSafeInteger(code) || !isValidXmlCodePoint(code)) {
      invalid = true;
      return "";
    }
    return String.fromCodePoint(code);
  });
  return invalid ? undefined : decoded;
}

function parseXmlPlist(xml: string): unknown {
  if (typeof xml !== "string" || !xml || Buffer.byteLength(xml, "utf8") > maxPlistBytes) return;
  let src = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
  if (src.includes("\r")) src = src.replace(/\r\n?/g, "\n");
  const len = src.length;
  let pos = 0;

  const skipSpaceAndComments = (): boolean => {
    while (pos < len) {
      while (pos < len && isXmlSpace(src.charCodeAt(pos))) pos++;
      if (src.startsWith("<!--", pos)) {
        const end = src.indexOf("-->", pos + 4);
        if (end === -1 || src.slice(pos + 4, end).includes("--") || (end > pos + 4 && src.charCodeAt(end - 1) === 0x2d))
          return false;
        pos = end + 3;
        continue;
      }
      break;
    }
    return true;
  };

  if (src.startsWith("<?xml", pos) && pos + 5 < len && isXmlSpace(src.charCodeAt(pos + 5))) {
    const end = src.indexOf("?>", pos + 5);
    if (end === -1) return;
    pos = end + 2;
  }
  if (!skipSpaceAndComments()) return;
  if (src.startsWith("<!DOCTYPE", pos) && pos + 9 < len && isXmlSpace(src.charCodeAt(pos + 9))) {
    const end = src.indexOf(">", pos + 9);
    if (end === -1) return;
    const body = src.slice(pos + 9, end);
    if (body.includes("[") || body.includes("<") || !/^\s+plist(?:\s|$)/.test(body)) return;
    pos = end + 1;
    if (!skipSpaceAndComments()) return;
  }

  if (!src.startsWith("<plist", pos)) return;
  const afterPlist = pos + 6 < len ? src.charCodeAt(pos + 6) : -1;
  if (afterPlist !== 0x3e && afterPlist !== 0x2f && !isXmlSpace(afterPlist)) return;
  const plistEnd = src.indexOf(">", pos + 6);
  if (plistEnd === -1) return;
  const plistAttrs = src.slice(pos + 6, plistEnd);
  if (
    plistAttrs.length > 512 ||
    plistAttrs.includes("<") ||
    plistAttrs.trimEnd().endsWith("/") ||
    !/^\s*(?:[a-zA-Z_:][a-zA-Z0-9_.:-]*\s*=\s*(?:"[^"<]*"|'[^'<]*')\s*)*$/.test(plistAttrs)
  )
    return;
  pos = plistEnd + 1;

  const readTextElement = (tagName: string): string | undefined => {
    const closePrefix = `</${tagName}`;
    let out = "";
    while (pos < len) {
      const lt = src.indexOf("<", pos);
      if (lt === -1) return;
      if (lt > pos) {
        const chunk = src.slice(pos, lt);
        if (chunk.includes("]]>")) return;
        const decoded = decodeXmlEntities(chunk);
        if (decoded === undefined) return;
        out = out ? out + decoded : decoded;
      }
      pos = lt;
      if (src.startsWith(closePrefix, pos)) {
        let cursor = pos + closePrefix.length;
        while (cursor < len && isXmlSpace(src.charCodeAt(cursor))) cursor++;
        if (cursor >= len || src.charCodeAt(cursor) !== 0x3e) return;
        pos = cursor + 1;
        return out;
      }
      if (src.startsWith("<![CDATA[", pos)) {
        const end = src.indexOf("]]>", pos + 9);
        if (end === -1) return;
        out += src.slice(pos + 9, end);
        pos = end + 3;
        continue;
      }
      if (src.startsWith("<!--", pos)) {
        const end = src.indexOf("-->", pos + 4);
        if (end === -1 || src.slice(pos + 4, end).includes("--") || (end > pos + 4 && src.charCodeAt(end - 1) === 0x2d))
          return;
        pos = end + 3;
        continue;
      }
      return;
    }
    return;
  };

  type StackFrame =
    | { kind: "root"; value?: unknown; hasValue: boolean }
    | { kind: "dict"; dict: PlistDict; pendingKey?: string }
    | { kind: "array"; items: unknown[] };
  const stack: StackFrame[] = [{ kind: "root", hasValue: false }];
  const canAcceptValue = (frame: StackFrame) =>
    frame.kind === "array" ||
    (frame.kind === "root" && !frame.hasValue) ||
    (frame.kind === "dict" && frame.pendingKey !== undefined);
  const pushValue = (value: unknown): boolean => {
    const top = stack[stack.length - 1];
    if (top.kind === "root") {
      if (top.hasValue) return false;
      top.value = value;
      top.hasValue = true;
      return true;
    }
    if (top.kind === "array") {
      top.items.push(value);
      return true;
    }
    if (top.pendingKey === undefined || Object.hasOwn(top.dict, top.pendingKey)) return false;
    top.dict[top.pendingKey] = value;
    top.pendingKey = undefined;
    return true;
  };

  while (pos < len) {
    if (!skipSpaceAndComments()) return;
    if (pos >= len || src.charCodeAt(pos) !== 0x3c) return;
    if (src.charCodeAt(pos + 1) === 0x2f) {
      const gt = src.indexOf(">", pos + 2);
      if (gt === -1) return;
      const closeMatch = src.slice(pos + 2, gt).match(/^([a-z]+)\s*$/);
      if (!closeMatch) return;
      const closeName = closeMatch[1];
      pos = gt + 1;
      const top = stack[stack.length - 1];
      if (closeName === "plist") {
        if (stack.length !== 1 || top.kind !== "root" || !top.hasValue) return;
        if (!skipSpaceAndComments() || pos !== len) return;
        return top.value;
      }
      if (closeName === "dict") {
        if (top.kind !== "dict" || top.pendingKey !== undefined) return;
        stack.pop();
        if (!pushValue(top.dict)) return;
        continue;
      }
      if (closeName === "array") {
        if (top.kind !== "array") return;
        stack.pop();
        if (!pushValue(top.items)) return;
        continue;
      }
      return;
    }
    const gt = src.indexOf(">", pos + 1);
    if (gt === -1) return;
    const rawOpen = src.slice(pos + 1, gt);
    if (rawOpen.includes("<")) return;
    const openMatch = rawOpen.match(/^([a-z]+)\s*(\/)?$/);
    if (!openMatch) return;
    const tagName = openMatch[1];
    const selfClosing = Boolean(openMatch[2]);
    pos = gt + 1;
    if (tagName === "dict") {
      if (selfClosing) {
        if (!pushValue(Object.create(null) as PlistDict)) return;
      } else {
        if (stack.length >= maxPlistDepth || !canAcceptValue(stack[stack.length - 1])) return;
        stack.push({ kind: "dict", dict: Object.create(null) as PlistDict });
      }
      continue;
    }
    if (tagName === "array") {
      if (selfClosing) {
        if (!pushValue([])) return;
      } else {
        if (stack.length >= maxPlistDepth || !canAcceptValue(stack[stack.length - 1])) return;
        stack.push({ kind: "array", items: [] });
      }
      continue;
    }
    if (tagName === "key") {
      const top = stack[stack.length - 1];
      if (top.kind !== "dict" || top.pendingKey !== undefined) return;
      const key = selfClosing ? "" : readTextElement("key");
      if (key === undefined || Object.hasOwn(top.dict, key)) return;
      top.pendingKey = key;
      continue;
    }
    if (tagName === "string") {
      const text = selfClosing ? "" : readTextElement("string");
      if (text === undefined || !pushValue(text)) return;
      continue;
    }
    if (tagName === "true" || tagName === "false") {
      if (!selfClosing && readTextElement(tagName) !== "") return;
      if (!pushValue(tagName === "true")) return;
      continue;
    }
    if (tagName === "integer") {
      if (selfClosing) return;
      const raw = readTextElement("integer");
      if (raw === undefined) return;
      const match = raw.trim().match(/^([+-]?)(?:0[xX]([0-9a-fA-F]+)|([0-9]+))$/);
      if (!match) return;
      const sign = match[1] === "-" ? -1 : 1;
      const num = sign * (match[2] !== undefined ? Number.parseInt(match[2], 16) : Number(match[3]));
      if (!Number.isFinite(num) || !pushValue(num)) return;
      continue;
    }
    if (tagName === "real") {
      if (selfClosing) return;
      const raw = readTextElement("real");
      if (raw === undefined) return;
      const trimmed = raw.trim();
      const lower = trimmed.toLowerCase();
      let num: number;
      if (lower === "inf" || lower === "+inf" || lower === "infinity" || lower === "+infinity") num = Infinity;
      else if (lower === "-inf" || lower === "-infinity") num = -Infinity;
      else if (lower === "nan" || lower === "+nan" || lower === "-nan") num = Number.NaN;
      else if (/^[+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(trimmed)) num = Number(trimmed);
      else return;
      if (!pushValue(num)) return;
      continue;
    }
    if (tagName === "data") {
      const raw = selfClosing ? "" : readTextElement("data");
      if (raw === undefined || !/^[A-Za-z0-9+/=\s]*$/.test(raw)) return;
      if (!pushValue(Buffer.from(raw.replace(/\s+/g, ""), "base64"))) return;
      continue;
    }
    if (tagName === "date") {
      if (selfClosing) return;
      const raw = readTextElement("date");
      if (raw === undefined) return;
      const trimmed = raw.trim();
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(trimmed)) return;
      const parsedDate = Date.parse(trimmed);
      if (Number.isNaN(parsedDate) || !pushValue(new Date(parsedDate))) return;
      continue;
    }
    return;
  }
  return;
}

function asDict(value: unknown): PlistDict | undefined {
  if (!value || typeof value !== "object") return;
  const proto = Object.getPrototypeOf(value);
  if (proto !== null && proto !== Object.prototype) return;
  return value as PlistDict;
}

function own(dict: PlistDict, key: string): unknown {
  return Object.hasOwn(dict, key) ? dict[key] : undefined;
}

function parseInactiveFlag(value: unknown): boolean | undefined {
  if (value === undefined) return false;
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && (value === 0 || value === 1)) return value === 1;
  return undefined;
}

function extractDNSFromPlist(raw: unknown): Snapshot {
  const root = asDict(raw);
  if (!root) return;
  const currentSetRef = own(root, "CurrentSet");
  if (typeof currentSetRef !== "string" || !currentSetRef.startsWith("/Sets/")) return;
  const setId = currentSetRef.slice("/Sets/".length);
  if (!setId || setId.includes("/")) return;

  const sets = asDict(own(root, "Sets"));
  if (!sets) return;
  const currentSet = asDict(own(sets, setId));
  if (!currentSet) return;
  const network = asDict(own(currentSet, "Network"));
  if (!network) return;
  const setServices = asDict(own(network, "Service"));
  if (!setServices) return;
  const networkServices = asDict(own(root, "NetworkServices"));
  if (!networkServices) return;

  const rows: Array<{ sortKey: string; service: Service }> = [];
  for (const [serviceId, rawSetEntry] of Object.entries(setServices)) {
    const setEntry = asDict(rawSetEntry);
    if (!setEntry) return;
    let targetId = serviceId;
    if (Object.hasOwn(setEntry, "__LINK__")) {
      const linkRef = setEntry.__LINK__;
      if (typeof linkRef !== "string" || !linkRef.startsWith("/NetworkServices/")) return;
      targetId = linkRef.slice("/NetworkServices/".length);
      if (!targetId || targetId.includes("/")) return;
    } else if (Object.hasOwn(setEntry, "Link")) {
      const linkRef = setEntry.Link;
      if (typeof linkRef !== "string" || !linkRef.startsWith("/NetworkServices/")) return;
      targetId = linkRef.slice("/NetworkServices/".length);
      if (!targetId || targetId.includes("/")) return;
    }

    const service = asDict(own(networkServices, targetId));
    if (!service) return;

    const rawInterface = own(service, "Interface");
    const iface = rawInterface === undefined ? undefined : asDict(rawInterface);
    if (rawInterface !== undefined && !iface) return;
    const serviceHidden = own(service, "HiddenConfiguration");
    const ifaceHidden = iface ? own(iface, "HiddenConfiguration") : undefined;
    if (
      (serviceHidden !== undefined && typeof serviceHidden !== "boolean") ||
      (ifaceHidden !== undefined && typeof ifaceHidden !== "boolean")
    )
      return;
    if (serviceHidden === true || ifaceHidden === true) {
      continue;
    }

    const name = own(service, "UserDefinedName");
    if (!validServiceName(name)) return;
    const serviceInactive = parseInactiveFlag(own(service, "__INACTIVE__"));
    const entryInactive = parseInactiveFlag(own(setEntry, "__INACTIVE__"));
    if (serviceInactive === undefined || entryInactive === undefined) return;
    const disabled = serviceInactive || entryInactive;

    let servers: string[] = [];
    const rawDns = own(service, "DNS");
    if (rawDns !== undefined) {
      const dns = asDict(rawDns);
      if (!dns || Object.hasOwn(dns, "__LINK__")) return;
      const dnsInactive = parseInactiveFlag(own(dns, "__INACTIVE__"));
      if (dnsInactive === undefined) return;
      // macOS NetworkExtension VPN services (e.g., Tailscale, ProtonVPN) carry
      // DNS.__INACTIVE__ = 1 even when networksetup -setdnsservers writes
      // ServerAddresses, and networksetup -getdnsservers still returns them.
      const rawAddresses = own(dns, "ServerAddresses");
      if (rawAddresses !== undefined) {
        if (!Array.isArray(rawAddresses)) return;
        for (const value of rawAddresses) {
          if (typeof value !== "string" || !isIP(value)) return;
        }
        servers = [...(rawAddresses as string[])];
      }
    }

    rows.push({
      sortKey: (disabled ? "*" : "") + name,
      service: { name, disabled, servers },
    });
  }

  if (!rows.length) return;
  if (new Set(rows.map((row) => row.service.name.toLowerCase())).size !== rows.length) return;
  rows.sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0));
  return rows.map((row) => row.service);
}

export function parsePreferencesPlist(xml: string): Snapshot {
  const parsed = parseXmlPlist(xml);
  if (parsed === undefined) return;
  return extractDNSFromPlist(parsed);
}

async function readBinaryPlist(filePath: string): Promise<Snapshot> {
  try {
    const { stdout } = await run(plutilTool, ["-convert", "json", "-o", "-", "--", filePath], {
      timeout: 2500,
      maxBuffer: maxPlistBytes,
      env: safeEnv,
    });
    return extractDNSFromPlist(JSON.parse(stdout));
  } catch (error) {
    const failure = error as { killed?: boolean; signal?: string; code?: number | string };
    if (failure.killed || failure.signal || failure.code === "ENOENT") return;
    try {
      const { stdout } = await run(plutilTool, ["-convert", "xml1", "-o", "-", "--", filePath], {
        timeout: 2500,
        maxBuffer: maxPlistBytes,
        env: safeEnv,
      });
      return parsePreferencesPlist(stdout);
    } catch {
      return;
    }
  }
}

export async function readDNSFromPlist(filePath = preferencesPlistPath): Promise<Snapshot> {
  let handle;
  try {
    handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return;
  }
  let raw: Buffer;
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size <= 0 || info.size > maxPlistBytes) return;
    raw = await handle.readFile();
  } catch {
    return;
  } finally {
    await handle.close().catch(() => undefined);
  }
  if (raw.length <= 0 || raw.length > maxPlistBytes) return;
  if (raw.length >= bplistMagic.length && raw.subarray(0, bplistMagic.length).equals(bplistMagic)) {
    return readBinaryPlist(filePath);
  }
  try {
    return parsePreferencesPlist(utf8Decoder.decode(raw));
  } catch {
    return;
  }
}

async function readDNSViaNetworksetup(query: typeof inspect): Promise<Snapshot> {
  try {
    const lines = (await query("-listallnetworkservices")).replace(/\r?\n$/, "").split(/\r?\n/);
    if (lines[0] !== networksetupHeader) return;
    const rows = lines.slice(1).sort();
    const names = rows.map((row) => row.replace(/^\*/, ""));
    if (!names.length || new Set(names.map((name) => name.toLowerCase())).size !== names.length) return;
    for (const name of names) {
      if (!validServiceName(name)) return;
    }
    const results = new Array<Service>(names.length);
    let next = 0;
    let failed = false;
    const worker = async () => {
      while (!failed) {
        const index = next++;
        if (index >= names.length) return;
        const name = names[index];
        try {
          const output = (await query("-getdnsservers", name)).trim();
          const servers = output === `There aren't any DNS Servers set on ${name}.` ? [] : output.split(/\s+/);
          if (!servers.every((value) => isIP(value))) throw new Error("Unknown DNS");
          results[index] = { name, disabled: rows[index].startsWith("*"), servers };
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(dnsQueryConcurrency, names.length) }, worker));
    return failed ? undefined : results;
  } catch {
    return;
  }
}

export async function readDNS(query?: typeof inspect, plistPath?: string): Promise<Snapshot> {
  if (!query || plistPath !== undefined) {
    const fromPlist = await readDNSFromPlist(plistPath ?? preferencesPlistPath);
    if (fromPlist) return fromPlist;
  }
  return readDNSViaNetworksetup(query ?? inspect);
}

export function dnsState(services: Snapshot) {
  if (!services) return "unknown";
  const affected = services.filter(hasTunnel);
  if (affected.some(({ servers }) => servers.some((s) => !tunnelResolvers.some((t) => t === s)))) return "mixed";
  return affected.length ? "present" : "absent";
}

// Names are shown in Connection Status only. Never store or log them.
export function leftoverDNS(services: Snapshot) {
  return (services ?? []).filter(hasTunnel).map((service) => ({
    name: service.name,
    // Other resolvers in the list belong to the user or another VPN.
    keep: service.servers.filter((server) => !tunnelResolvers.some((address) => address === server)).length > 0,
  }));
}

export function sameDNS(a: Snapshot, b: Snapshot) {
  return a && b ? digest(a) === digest(b) : a === b;
}

export function repairExpired(time: number, now = Date.now()) {
  const age = now - time;
  return !Number.isFinite(age) || age < 0 || age > repairWindowMs;
}

// A single fingerprint covers service membership, enabled flags and resolver order.
// Never persist service names or addresses. Consume the old record before each change.
const path = (dir: string) => join(dir, "dns-session.json");
type SessionRecord = { baseline: string; session: string; watcher?: string };
type RepairRecord = { baseline: string; residual: string; time: number };
type Record = SessionRecord | RepairRecord;

function parseRecord(raw: unknown): Record | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const obj = raw as { [key: string]: unknown };
  const keys = Object.keys(obj).sort();
  if (
    (keys.length === 2 ||
      (keys.length === 3 && keys[2] === "watcher" && typeof obj.watcher === "string" && hex64.test(obj.watcher))) &&
    keys[0] === "baseline" &&
    keys[1] === "session" &&
    typeof obj.baseline === "string" &&
    hex64.test(obj.baseline) &&
    typeof obj.session === "string" &&
    hex64.test(obj.session)
  )
    return { baseline: obj.baseline, session: obj.session, watcher: obj.watcher as string | undefined };
  if (
    keys.length === 3 &&
    keys[0] === "baseline" &&
    keys[1] === "residual" &&
    keys[2] === "time" &&
    typeof obj.baseline === "string" &&
    hex64.test(obj.baseline) &&
    typeof obj.residual === "string" &&
    hex64.test(obj.residual) &&
    typeof obj.time === "number" &&
    Number.isSafeInteger(obj.time) &&
    obj.time > 0
  )
    return { baseline: obj.baseline, residual: obj.residual, time: obj.time };
}

async function saved(dir: string): Promise<Record | undefined> {
  let handle;
  try {
    handle = await open(path(dir), constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return;
  }
  try {
    const info = await handle.stat();
    if (
      !info.isFile() ||
      (process.getuid && info.uid !== process.getuid()) ||
      info.size <= 0 ||
      info.size > maxRecordBytes
    )
      return;
    return parseRecord(JSON.parse(await handle.readFile("utf8")));
  } catch {
    return;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

async function storeRecord(dir: string, record: Record) {
  const temp = join(dir, `dns-session.tmp.${process.pid}.${randomBytes(6).toString("hex")}`);
  await writeFile(temp, JSON.stringify(record), { mode: 0o600, flag: "wx" });
  try {
    await link(temp, path(dir));
  } finally {
    await unlink(temp).catch(() => undefined);
  }
}

// launchd keeps the same job running while the CLI replaces a failed tunnel.
// A matching job is evidence of continuity, not proof of who issued the connect.
async function watcherRun() {
  const uid = process.getuid?.();
  if (uid === undefined) return;
  const label = "com.steve.protonvpn.watch";
  try {
    const { stdout } = await run("/bin/launchctl", ["print", `gui/${uid}/${label}`], {
      timeout: 1500,
      env: safeEnv,
      maxBuffer: 65536,
    });
    const field = (key: string) =>
      stdout
        .split("\n")
        .find((line) => line.startsWith(`\t${key} = `))
        ?.split(" = ")[1];
    const ids = [field("asid"), field("pid"), field("runs")];
    if (field("state") !== "running" || !ids.every((id) => id && /^[1-9]\d*$/.test(id))) return;
    return ids.join(":");
  } catch {
    return;
  }
}

async function watcherFingerprint(report: Report, inspect = watcherRun) {
  const s = report.status;
  if (
    !report.executable ||
    report.officialApp !== false ||
    s?.state !== "Connected" ||
    !s.session ||
    !s.server ||
    !s.country ||
    s.secureCore === undefined ||
    (s.secureCore && !s.entry) ||
    s.customDNS !== false
  )
    return;
  const job = await inspect();
  if (!job) return;
  return createHash("sha256")
    .update(JSON.stringify([job, report.executable, s.country, s.secureCore, s.entry]))
    .digest("hex");
}

export async function beginDNS(
  dir: string,
  before: Report,
  services: Snapshot,
  disconnect = false,
  inspect = watcherRun,
) {
  const record = await saved(dir);
  await unlink(path(dir)).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (before.status?.state === "Disconnected")
    return services && dnsState(services) === "absent" ? digest(services) : undefined;
  if (!record || !("session" in record)) return;
  if (record.session === before.status?.session) return record.baseline;
  // Never transfer a changed session's baseline to a new connection. On disconnect,
  // require the current tunnel DNS to explain every difference from the original.
  if (
    disconnect &&
    record.watcher &&
    services &&
    candidates(services, record.baseline) &&
    record.watcher === (await watcherFingerprint(before, inspect))
  )
    return record.baseline;
}

function candidates(services: Service[], baseline: string) {
  const targets = services.filter(protonOnly);
  if (!targets.length) return;
  // Only offer a plan if replacing only Proton resolvers with automatic DNS
  // would reproduce the entire pre-connection snapshot, including manual lists.
  const proposed = services.map((s) => (protonOnly(s) ? { ...s, servers: [] } : s));
  if (digest(proposed) === baseline) return targets.map((s) => s.name);
}

// wg-quick restores DNS in a background route monitor, even after CLI exit.
// Keep the proven 1200 + 1000 (+ 1000 on drift) schedule: live teardown testing
// showed wg-quick can still modify service DNS >1-3 s after CLI exit.
export async function settled(read = readDNS, wait = pause) {
  await wait(1200);
  const first = await read();
  await wait(1000);
  const last = await read();
  if (sameDNS(first, last)) return last;
  await wait(1000);
  return last && sameDNS(last, await read()) ? last : undefined;
}

export type FinishDNSOutcome = "repair" | "tunnel" | "dns" | undefined;

export async function finishDNS(
  dir: string,
  baseline: string | undefined,
  after: Report,
  check = settled,
  now = Date.now,
  tunnel: () => Promise<TunnelDNSState> = checkResolverTunnel,
  inspect = watcherRun,
): Promise<FinishDNSOutcome> {
  if (after.status?.state === "Connected") {
    if (baseline && after.status.session)
      await storeRecord(dir, {
        baseline,
        session: after.status.session,
        watcher: await watcherFingerprint(after, inspect),
      });
    return;
  }
  if (after.status?.state !== "Disconnected") return "dns";
  // Record verified disconnection time before waiting for DNS to settle.
  const disconnectedAt = now();
  const services = await check();
  if (!services) return "dns";
  if (baseline && candidates(services, baseline)) {
    await storeRecord(dir, { baseline, residual: digest(services), time: disconnectedAt });
    const tunnelState = await tunnel();
    if (tunnelState === "active") return "tunnel";
    return tunnelState === "clear" && after.officialApp === false ? "repair" : "dns";
  }
  const state = dnsState(services);
  if (state === "present" || state === "mixed") {
    return (await tunnel()) === "active" ? "tunnel" : "dns";
  }
  if (state !== "absent" || (baseline && digest(services) !== baseline)) return "dns";
}

export async function repairPlan(
  dir: string,
  services: Snapshot,
  now = Date.now,
  tunnel: () => Promise<TunnelDNSState> = checkResolverTunnel,
) {
  const record = await saved(dir);
  if (!services || !record || !("residual" in record) || record.residual !== digest(services)) return;
  if (repairExpired(record.time, now())) return;
  const names = candidates(services, record.baseline);
  if (!names) return;
  if ((await tunnel()) !== "clear") return;
  return { names, time: record.time };
}

function restoreService(name: string, fd: number) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(tool, ["-setdnsservers", name, "Empty"], {
      stdio: ["ignore", "ignore", "ignore", fd],
      env: safeEnv,
    });
    child.once("error", reject);
    child.once("close", (code) => (code === 0 ? resolve() : reject(new Error("DNS update failed"))));
  });
}

export type RepairOutcome =
  | { ok: true; restored: string[] }
  | {
      ok: false;
      restored: string[];
      reason: "invalid" | "expired" | "state" | "tunnel" | "drift" | "failed" | "unverified";
    };

// Called only after confirmation, under the same lock as connection commands.
export async function repairDNS(
  dir: string,
  fd: number,
  approved: { names: string[]; time: number },
  status: () => Promise<Report>,
  read = readDNS,
  restore = restoreService,
  now = Date.now,
  tunnel: () => Promise<TunnelDNSState> = checkResolverTunnel,
  wait = pause,
): Promise<RepairOutcome> {
  const expected = await read();
  let tunnelState: TunnelDNSState | undefined;
  const checkTunnel = async () => (tunnelState = await tunnel());
  const plan = await repairPlan(dir, expected, now, checkTunnel);
  if (
    !expected ||
    !plan ||
    plan.time !== approved.time ||
    JSON.stringify(plan.names) !== JSON.stringify(approved.names)
  )
    return {
      ok: false,
      restored: [],
      reason: repairExpired(approved.time, now()) ? "expired" : tunnelState === "active" ? "tunnel" : "invalid",
    };
  await unlink(path(dir));
  const disconnected = async () => {
    const report = await status();
    return report.status?.state === "Disconnected" && report.officialApp === false;
  };
  const restored: string[] = [];
  for (const name of plan.names) {
    const [isDisconnected, currentTunnel, currentDNS] = await Promise.all([disconnected(), tunnel(), read()]);
    if (!isDisconnected) return { ok: false, restored, reason: "state" };
    if (currentTunnel !== "clear")
      return { ok: false, restored, reason: currentTunnel === "active" ? "tunnel" : "unverified" };
    if (!sameDNS(expected, currentDNS)) return { ok: false, restored, reason: "drift" };
    if (repairExpired(plan.time, now())) return { ok: false, restored, reason: "expired" };
    try {
      await restore(name, fd);
    } catch {
      return { ok: false, restored, reason: "failed" };
    }
    expected.find((s) => s.name === name)!.servers = [];
    restored.push(name);
  }
  // networksetup -setdnsservers commits synchronously before exit 0 with no wg-quick
  // route monitor running; verify immediately, then confirm stability alongside state and tunnel.
  const first = await read();
  if (!sameDNS(expected, first)) return { ok: false, restored, reason: "unverified" };
  await wait(200);
  const [second, stillDisconnected, finalTunnel] = await Promise.all([read(), disconnected(), tunnel()]);
  if (!sameDNS(expected, second) || !stillDisconnected) return { ok: false, restored, reason: "unverified" };
  if (finalTunnel === "clear") return { ok: true, restored };
  return { ok: false, restored, reason: finalTunnel === "active" ? "tunnel" : "unverified" };
}
