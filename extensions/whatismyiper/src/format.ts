// Pure helpers with no Raycast imports, so scripts/raycast/format.test.ts can run them under plain Node.
import { isIP } from "node:net";

export const NOT_CHECKED = "Not checked";

/** A list match is three-state: true = listed, false = checked and not listed, null = not checked. */
export function listMatch(value: boolean | null | undefined, listed = "Listed"): string {
  if (value === true) return listed;
  if (value === false) return "Not listed";
  return NOT_CHECKED;
}

/**
 * The API's vpn_or_datacenter is true or null, never false: a miss on the X4B list
 * is not proof, so the API leaves it null (privacyFromVerdict in packages/core/src/feeds.ts).
 * Null therefore means "no match, or the list was not checked".
 */
export function vpnListMatch(value: boolean | null | undefined): string {
  return value === true ? "Listed" : "No match or not checked";
}

export function countryName(code: string | null | undefined, name?: string | null): string | null {
  if (name) return name;
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export function flag(code: string | null | undefined): string {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function place(
  location: {
    city?: string | null;
    region?: string | null;
    country?: string | null;
    country_code?: string | null;
  } | null,
): string | null {
  if (!location) return null;
  const country = countryName(location.country_code, location.country);
  const parts = [location.city, location.region !== location.city ? location.region : null, country].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length ? parts.join(", ") : null;
}

export function asLabel(asn: number | null | undefined, name: string | null | undefined): string | null {
  if (asn == null && !name) return null;
  if (asn == null) return name ?? null;
  return name ? `AS${asn} ${name}` : `AS${asn}`;
}

/** "13335", "AS13335", "as 13335" → "13335"; anything else → null. */
export function normalizeAsn(input: string): string | null {
  const match = /^\s*(?:AS\s*)?(\d{1,10})\s*$/i.exec(input);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 0 && value <= 4294967295 ? String(value) : null;
}

export function isIpAddress(input: string): boolean {
  return isIP(input.trim()) !== 0;
}

/** A host name worth resolving: letters, digits, hyphens and at least one dot. */
export function isHostName(input: string): boolean {
  const host = input.trim().replace(/\.$/, "");
  return (
    host.length <= 253 &&
    host.includes(".") &&
    host.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  );
}

/** Pulls a host out of a pasted URL such as https://example.com/path. */
export function hostFromInput(input: string): string {
  const trimmed = input.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed).hostname.replace(/^\[|\]$/g, "");
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export function formatCount(value: string | number | null | undefined): string | null {
  if (value == null) return null;
  try {
    return BigInt(value).toLocaleString("en-US");
  } catch {
    return String(value);
  }
}

export const DNS_STATUS: Record<number, string> = {
  0: "NOERROR",
  1: "FORMERR",
  2: "SERVFAIL",
  3: "NXDOMAIN",
  4: "NOTIMP",
  5: "REFUSED",
};

export function formatTtl(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.round(seconds / 360) / 10}h`;
  return `${Math.round(seconds / 8640) / 10}d`;
}
