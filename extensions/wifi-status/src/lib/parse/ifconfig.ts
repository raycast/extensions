/** One IPv6 address of an interface, as `ifconfig` lists it. */
export interface Ipv6Address {
  address: string;
  /** fe80::/10: only reachable on the local link. */
  linkLocal: boolean;
  /** A privacy address that changes over time (macOS uses it for outgoing connections). */
  temporary: boolean;
  /** Deprecated (on its way out): never the one to show. */
  deprecated: boolean;
}

export interface IfconfigReading {
  /** The hardware (MAC) address in use (a private Wi-Fi address when macOS uses one). */
  mac: string | null;
  ipv4: string[];
  ipv6: Ipv6Address[];
}

const MAC = /^[0-9a-f]{1,2}(:[0-9a-f]{1,2}){5}$/i;
const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const V6 = /^[0-9a-f:.]+$/i;

/** True for a dotted IPv4 address with every part 0 to 255. */
export function isIpv4(s: string | null | undefined): s is string {
  const m = s?.match(V4);
  return Boolean(m && m.slice(1).every((p) => Number(p) <= 255));
}

/** True for an IPv6 address (hex groups and colons, at most one "::"; an embedded IPv4 tail is allowed). */
export function isIpv6(s: string | null | undefined): s is string {
  if (!s || !s.includes(":") || !V6.test(s) || s.length > 45) return false;
  if ((s.match(/::/g) ?? []).length > 1) return false;
  const groups = s.split(":").filter(Boolean);
  return groups.length <= 8 && groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g) || isIpv4(g));
}

/**
 * Parses `ifconfig <port>`: the `ether` line, every `inet` and every `inet6` (the `%en0` scope dropped,
 * with its flags). Lines that don't fit are skipped, so a changed or partial output gives fewer facts, never
 * wrong ones.
 */
export function parseIfconfig(text: string): IfconfigReading {
  const out: IfconfigReading = { mac: null, ipv4: [], ipv6: [] };
  for (const raw of text.split("\n")) {
    const words = raw.trim().split(/\s+/);
    const [key, value] = words;
    if (!value) continue;
    if (key === "ether" && !out.mac && MAC.test(value)) out.mac = value.toLowerCase();
    else if (key === "inet" && isIpv4(value)) out.ipv4.push(value);
    else if (key === "inet6") {
      const address = value.split("%")[0].toLowerCase();
      if (!isIpv6(address)) continue;
      const flags = words.slice(2);
      out.ipv6.push({
        address,
        linkLocal: /^fe[89ab]/i.test(address),
        temporary: flags.includes("temporary"),
        deprecated: flags.includes("deprecated"),
      });
    }
  }
  return out;
}

/**
 * The IPv6 address to show: a global one before a link-local one, the stable (secured) one before a
 * temporary one, never a deprecated one when another exists. Null when the port has none.
 */
export function pickIpv6(list: Ipv6Address[]): string | null {
  const rank = (a: Ipv6Address) => (a.linkLocal ? 4 : 0) + (a.deprecated ? 2 : 0) + (a.temporary ? 1 : 0);
  return [...list].sort((a, b) => rank(a) - rank(b))[0]?.address ?? null;
}

/** `ipconfig getifaddr <port>`: one IPv4 address, or null (no address, or the port is down). */
export function parseGetifaddr(text: string): string | null {
  const line = text.trim().split("\n")[0]?.trim() ?? "";
  return isIpv4(line) ? line : null;
}

/** `scutil --get <name>`: the value, or null for "<name>: not set" and empty output. */
export function parseScutilGet(text: string): string | null {
  const line = text.split("\n")[0]?.trim() ?? "";
  if (!line || /: not set$/.test(line)) return null;
  // A name, not a sentence: control characters would only garble the picture and the clipboard.
  const clean = [...line].filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join("");
  return clean.slice(0, 120) || null;
}
