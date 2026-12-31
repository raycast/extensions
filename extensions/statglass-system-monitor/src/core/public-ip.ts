// The address this Mac has on the internet. Asked of an outside service, and only once the user has picked one. Pure.

export type IpService = "cloudflare" | "ipify";
export const IP_SERVICE: Record<IpService, { name: string; url: (v: 4 | 6) => string }> = {
  // Also says which country the address belongs to.
  cloudflare: { name: "Cloudflare", url: () => "https://www.cloudflare.com/cdn-cgi/trace" },
  ipify: { name: "ipify", url: (v) => (v === 4 ? "https://api.ipify.org" : "https://api6.ipify.org") },
};
export const isIpService = (s: unknown): s is IpService => s === "cloudflare" || s === "ipify";

/** A bare request: no settings file, and not even the name of the program. */
export const curlArgs = (service: IpService, v: 4 | 6) => [
  "-q",
  "-sf",
  `-${v}`,
  ...["--proto", "=https", "--max-time", "6", "-A", ""],
  IP_SERVICE[service].url(v),
];

export type PublicIp = {
  service: IpService;
  at: number;
  /** The network it was asked on. */
  network: string;
  v4?: string;
  v6?: string;
  /** Two letters. */
  country?: string;
};

const V4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const V6 = /^[0-9a-f:]*:[0-9a-f:.]+$/i;

/** Anything that is not an address, such as the login page of a hotel, counts as no answer. */
export function parseAnswer(text: string, v: 4 | 6): { ip?: string; country?: string } {
  const body = text.trim();
  const ip = /^ip=(\S+)$/m.exec(body)?.[1] ?? body;
  if (!(v === 4 ? V4 : V6).test(ip) || ip.length > 45) return {};
  const country = /^loc=([A-Z]{2})$/m.exec(body)?.[1];
  return { ip, country: country === "XX" ? undefined : country };
}

const FRESH_MS = 15 * 60_000;
export const isFresh = (p: PublicIp | undefined, service: IpService, network: string, now: number) =>
  !!p && p.service === service && p.network === network && now >= p.at && now - p.at < FRESH_MS;

/** "India" for "IN". */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
