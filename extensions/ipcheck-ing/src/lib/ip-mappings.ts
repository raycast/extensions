import { isIPv6, isValidIP } from "./valid-ip";

export interface IpMappingRule {
  version: 4 | 6;
  network: bigint;
  prefixLength: number;
  label: string;
}

interface ParsedIP {
  version: 4 | 6;
  value: bigint;
}

/**
 * Parse custom IP-to-label overrides formatted as comma- or newline-separated
 * `IP=Text` (or `CIDR=Text`) entries. Invalid entries are ignored so a partially
 * typed preference never breaks the menu bar command.
 */
export function parseIpMappings(raw: string | undefined): IpMappingRule[] {
  if (!raw) return [];

  const rules: IpMappingRule[] = [];
  for (const entry of raw.split(/[,\n]/)) {
    const eqIndex = entry.indexOf("=");
    if (eqIndex <= 0) continue;

    const pattern = entry.slice(0, eqIndex).trim();
    const label = entry.slice(eqIndex + 1).trim();
    if (!pattern || !label) continue;

    const parsed = parsePattern(pattern);
    if (!parsed) continue;

    rules.push({ ...parsed, label });
  }
  return rules;
}

/**
 * Return the custom label configured for `ip`, if any. More specific matches
 * (e.g. an exact IP over a CIDR range) take precedence; ties favor later entries.
 */
export function findIpMapping(ip: string, rules: readonly IpMappingRule[]): string | undefined {
  if (rules.length === 0) return undefined;

  const parsed = parseIP(ip);
  if (!parsed) return undefined;

  const maxBits = parsed.version === 4 ? 32 : 128;
  let best: IpMappingRule | undefined;

  for (const rule of rules) {
    if (rule.version !== parsed.version) continue;
    const shift = BigInt(maxBits - rule.prefixLength);
    if (parsed.value >> shift === rule.network) {
      if (!best || rule.prefixLength >= best.prefixLength) {
        best = rule;
      }
    }
  }

  return best?.label;
}

function parsePattern(pattern: string): Omit<IpMappingRule, "label"> | undefined {
  const slashIndex = pattern.indexOf("/");
  if (slashIndex === -1) {
    const parsed = parseIP(pattern);
    if (!parsed) return undefined;
    return {
      version: parsed.version,
      network: parsed.value,
      prefixLength: parsed.version === 4 ? 32 : 128,
    };
  }

  const addressPart = pattern.slice(0, slashIndex).trim();
  const prefixPart = pattern.slice(slashIndex + 1).trim();
  if (!/^\d+$/.test(prefixPart)) return undefined;

  const parsed = parseIP(addressPart);
  if (!parsed) return undefined;

  const maxBits = parsed.version === 4 ? 32 : 128;
  const prefixLength = Number(prefixPart);
  if (prefixLength < 0 || prefixLength > maxBits) return undefined;

  const shift = BigInt(maxBits - prefixLength);
  return {
    version: parsed.version,
    network: parsed.value >> shift,
    prefixLength,
  };
}

function parseIP(raw: string): ParsedIP | undefined {
  const address = raw.split("%")[0].trim();
  if (!isValidIP(address)) return undefined;

  if (!isIPv6(address)) {
    return { version: 4, value: parseIPv4(address) };
  }

  return { version: 6, value: parseIPv6(address) };
}

function parseIPv4(address: string): bigint {
  return address.split(".").reduce((total, octet) => (total << 8n) + BigInt(Number(octet)), 0n);
}

function parseIPv6(address: string): bigint {
  const doubleColonParts = address.split("::");
  const leftRaw = doubleColonParts[0] ? doubleColonParts[0].split(":") : [];
  const rightRaw = doubleColonParts[1] ? doubleColonParts[1].split(":") : [];

  const left = expandEmbeddedIPv4(leftRaw);
  const right = expandEmbeddedIPv4(rightRaw);
  const missingZeroes = 8 - (left.length + right.length);
  const hextets = [...left, ...Array<number>(missingZeroes).fill(0), ...right];

  return hextets.reduce((total, hextet) => (total << 16n) + BigInt(hextet), 0n);
}

function expandEmbeddedIPv4(groups: string[]): number[] {
  const out: number[] = [];
  for (const group of groups) {
    if (group.includes(".")) {
      const octets = group.split(".").map(Number);
      out.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
    } else {
      out.push(parseInt(group, 16));
    }
  }
  return out;
}
