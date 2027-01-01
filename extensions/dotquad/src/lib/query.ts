import { detect } from "@dotquad/net";

export type Query =
  | { kind: "ip"; value: string }
  | { kind: "domain"; value: string }
  | { kind: "asn"; value: string }
  | { kind: "cidr"; value: string };

function known(v: string): Query | null {
  switch (detect(v).kind) {
    case "IPv4":
    case "IPv6":
      return { kind: "ip", value: v.toLowerCase() };
    case "Domain":
      return { kind: "domain", value: v.toLowerCase() };
    case "ASN":
      return { kind: "asn", value: v.toUpperCase() };
    case "CIDR":
      return { kind: "cidr", value: v.toLowerCase() };
    default:
      return null;
  }
}

/**
 * What the typed or pasted text is, or null when Dotquad can't look it up. Drops quotes, brackets
 * and trailing punctuation, and takes the host from a link or an address with a port.
 */
export function parseQuery(text: string): Query | null {
  // Keeps the last colons at first: they can be part of an address, as in "2001:db8::".
  const bare = text.trim().replace(/^["'(<[]+|[">)\]'.,;!?]+$/g, "");
  const v = bare.replace(/[">)\]'.,;:!?]+$/, "");
  if (!v || v.length > 2048) return null;
  const direct = known(bare) ?? known(v);
  if (direct) return direct;
  if (/\s/.test(v) || !/[.:]/.test(v)) return null;
  // A range with a prefix that's too long, as in "8.8.8.8/33", not an address with a path.
  if (/^[\d.]+\/\d+$/.test(v)) return null;
  try {
    // Read the untrimmed text: trimming can take the bracket off "[2001:db8::1]".
    const raw = text.trim();
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
    const query = known(host.replace(/^\[|\]$/g, ""));
    // URL turns numbers like "1.5" into an IPv4 address nobody typed. It also shortens IPv6, which is fine.
    if (query?.kind === "ip" && !query.value.includes(":") && !text.includes(query.value)) return null;
    return query;
  } catch {
    return null;
  }
}
