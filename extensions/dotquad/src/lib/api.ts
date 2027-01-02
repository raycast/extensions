import { createClient } from "@dotquad/net";
import type { DnsName, LinkCheck, Report, Whois } from "./types";

/**
 * Dotquad's keyless routes, the ones its browser extension uses. They share the website's limits
 * per visitor, so nobody needs an account. Nothing looked up is kept, here or on the server.
 */
const client = createClient({ baseUrl: "https://api.dotquad.app/ext" });

export interface DomainInfo {
  dns: DnsName | null;
  whois: Whois | null;
}

export const api = {
  me: () => client.me(),
  ip: (ip: string) => client.ip(ip),
  asn: (asn: string) => client.whois(asn) as Promise<unknown> as Promise<Whois>,
  check: (domain: string) => client.check(domain) as Promise<unknown> as Promise<Report>,
  link: (url: string) => client.link(url) as Promise<unknown> as Promise<LinkCheck>,
  /** DNS and registration together. One can fail and the other still shows. */
  async domain(domain: string): Promise<DomainInfo> {
    const [dns, whois] = await Promise.allSettled([client.dns(domain), client.whois(domain)]);
    if (dns.status === "rejected" && whois.status === "rejected") throw dns.reason;
    return {
      dns: dns.status === "fulfilled" ? (dns.value as unknown as DnsName) : null,
      whois: whois.status === "fulfilled" ? (whois.value as unknown as Whois) : null,
    };
  },
};
