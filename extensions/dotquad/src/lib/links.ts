/** Links to dotquad.app, tagged so the site can count visits from Raycast. */
export function siteLink(path: string, params: Record<string, string> = {}): string {
  const url = new URL(path, "https://dotquad.app");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("ref", "raycast");
  return url.toString();
}

export const links = {
  ip: (ip: string) => siteLink("/", { ip }),
  report: (domain: string) => siteLink(`/check/${encodeURIComponent(domain)}`),
  dns: (domain: string) => siteLink("/dns/", { q: domain }),
  asn: (asn: string) => siteLink(`/asn/${asn.replace(/^as/i, "")}`),
  vpn: () => siteLink("/vpn-test/"),
  speed: () => siteLink("/speed-test/"),
  link: (url: string) => siteLink("/link-check/", { q: url }),
  subnet: (cidr: string) => siteLink("/subnet/", { q: cidr }),
};
