import { calculate, formatAddress, formatCount, parseInput, rangeKind, wildcard, type Lookup } from "@dotquad/net";
import type { DomainInfo } from "./api";
import type { Privacy, Whois } from "./types";

/** One line of a result: what it is, its value, and where it came from. */
export interface Row {
  id: string;
  label: string;
  value: string;
  source?: string | null;
  /** A few words beside the value, such as what a number means. */
  note?: string;
  /** Worth a second look: a VPN address, or a domain registered last week. */
  flag?: boolean;
  /** An address, domain or ASN that can be looked up in turn. */
  lookUp?: string;
}

const countries = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string | null): string | null {
  if (!code) return null;
  try {
    return countries.of(code) ?? code;
  } catch {
    return code;
  }
}

export function placeName({ city, region, country }: Lookup["location"]): string {
  const parts = [city, region === city ? null : region, countryName(country)].filter(Boolean);
  return parts.join(", ") || "Unknown";
}

export function privacyLabel(privacy: Lookup["privacy"]): string {
  const p = privacy as Privacy | null;
  if (!p) return "Not checked";
  if (p.relay) return p.relay;
  const kinds = [p.vpn && "VPN", p.proxy && "Proxy", p.tor && "Tor", p.hosting && "Hosting"].filter(Boolean);
  if (!kinds.length) return "Not a known VPN or datacenter address";
  return p.provider ? `${kinds.join(", ")} (${p.provider})` : kinds.join(", ");
}

export function addressRows(l: Lookup): Row[] {
  const p = l.privacy as Privacy | null;
  const rows: (Row | null)[] = [
    { id: "ip", label: "IP address", value: l.ip },
    {
      id: "privacy",
      label: "Privacy detection",
      value: privacyLabel(l.privacy),
      source: l.sources.privacy?.name,
      flag: Boolean(p && !p.relay && (p.vpn || p.proxy || p.tor || p.hosting)),
    },
    {
      id: "location",
      label: "Location",
      value: placeName(l.location),
      source: (l.location.city ? l.sources.location : l.sources.country)?.name,
    },
    l.network.org ? { id: "org", label: "Network", value: l.network.org, source: l.sources.network?.name } : null,
    l.network.asn
      ? {
          id: "asn",
          label: "ASN",
          value: `AS${l.network.asn}`,
          source: l.sources.network?.name,
          lookUp: `AS${l.network.asn}`,
        }
      : null,
    l.network.prefix
      ? {
          id: "prefix",
          label: "Range",
          value: l.network.prefix,
          source: l.sources.network?.name,
          lookUp: l.network.prefix,
        }
      : null,
    l.hostname
      ? {
          id: "hostname",
          label: "Reverse DNS",
          value: l.hostname,
          source: l.sources.hostname?.name,
        }
      : null,
    l.location.timezone
      ? {
          id: "timezone",
          label: "Time zone",
          value: l.location.timezone,
          source: l.sources.timezone?.name,
        }
      : null,
  ];
  return rows.filter((r): r is Row => r !== null);
}

/** The range's name when an address is private or reserved, so it's explained without a request. */
export function reservedRange(ip: string): string | null {
  const parsed = parseInput(ip);
  if (!parsed) return null;
  // The address alone: without a prefix, parseInput takes the /64 or /24 around it.
  const kind = rangeKind(calculate({ ...parsed, prefix: parsed.family === 6 ? 128 : 32 }));
  return kind === "Public" ? null : kind;
}

export function subnetRows(text: string): Row[] {
  const parsed = parseInput(text);
  if (!parsed) return [];
  const s = calculate(parsed);
  const show = (n: bigint) => formatAddress(n, s.family);
  const rows: Row[] = [
    { id: "network", label: "Range", value: `${show(s.network)}/${s.prefix}` },
    { id: "kind", label: "Kind", value: rangeKind(s) },
    { id: "first", label: "First usable address", value: show(s.firstHost) },
    { id: "last", label: "Last usable address", value: show(s.lastHost) },
    {
      id: "hosts",
      label: "Usable addresses",
      value: formatCount(s.hosts, s.family === 6 ? 128 - s.prefix : 32 - s.prefix),
    },
  ];
  if (s.family === 4) {
    rows.push(
      { id: "mask", label: "Subnet mask", value: show(s.mask) },
      { id: "wildcard", label: "Wildcard mask", value: show(wildcard(s)) },
    );
  }
  return rows;
}

const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

export function domainRows(domain: string, { dns, whois }: DomainInfo): Row[] {
  const rows: Row[] = [{ id: "domain", label: "Domain", value: domain }];
  const age = whois?.age;
  if (age && age.level !== "good") rows.push({ id: "age", label: "Age", value: age.title, flag: true });
  if (dns) {
    const addresses = [...dns.records.A, ...dns.records.AAAA].map((r) => r.address);
    addresses.forEach((ip, i) =>
      rows.push({ id: `address-${i}`, label: "Address", value: ip, source: "DNS", lookUp: ip }),
    );
    if (!addresses.length) rows.push({ id: "address", label: "Address", value: "None", source: "DNS" });
    // An empty exchange is a null MX: the domain says it takes no mail.
    const mail = [...dns.records.MX].filter((r) => r.exchange).sort((a, b) => a.priority - b.priority);
    mail.forEach((r, i) => rows.push({ id: `mail-${i}`, label: "Mail server", value: r.exchange, source: "DNS" }));
    dns.records.NS.forEach((ns, i) => rows.push({ id: `ns-${i}`, label: "Nameserver", value: ns, source: "DNS" }));
  } else {
    rows.push({ id: "dns", label: "DNS", value: "Couldn't be checked" });
  }
  if (whois) {
    const add = (id: string, label: string, value: string | null | undefined) => {
      if (value) rows.push({ id, label, value, source: "WHOIS" });
    };
    add("registrar", "Registrar", whois.registrar?.name);
    add("registered", "Registered", whois.dates.registered && date(whois.dates.registered));
    add("expires", "Expires", whois.dates.expires && date(whois.dates.expires));
  } else {
    rows.push({ id: "whois", label: "Registration", value: "Couldn't be checked" });
  }
  return rows;
}

export function asnRows(asn: string, whois: Whois): Row[] {
  const rows: Row[] = [{ id: "asn", label: "ASN", value: asn }];
  const add = (id: string, label: string, value: string | null | undefined) => {
    if (value) rows.push({ id, label, value, source: "WHOIS" });
  };
  add("holder", "Owner", whois.holder?.organization);
  add("name", "Name", whois.name);
  add("country", "Country", countryName(whois.holder?.country ?? null));
  add("registered", "Registered", whois.dates.registered && date(whois.dates.registered));
  add("abuse", "Abuse contact", whois.abuse_email);
  return rows;
}

/** Every row as plain text, for a ticket or a chat. */
export const rowsText = (rows: Row[]) => rows.map((r) => `${r.label}: ${r.value}`).join("\n");
