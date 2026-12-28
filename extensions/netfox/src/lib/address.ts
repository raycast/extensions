/**
 * What the extension opens or puts in a command, built from an address and nothing else. A
 * device's name is what the device says it is called: `192.168.1.9@example.com` or `x; rm -rf ~`
 * must not reach a URL or a shell. The rules are Netfox's own (`SystemClientHandoff`): the host is
 * a numeric IPv4 address written again from its four numbers, with no path and no query.
 */

/**
 * `192.168.1.9` when the text is exactly that and belongs to a private network, or null. An
 * octet with a leading zero is refused: one program reads `010` as ten and another as eight. An
 * address anyone on the internet can hold is refused too, so a device that claims one does not
 * send the browser out of the network.
 */
export function lanAddress(text: string | null | undefined): string | null {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text ?? "")?.slice(1);
  if (!parts || parts.some((part) => part.length > 1 && part.startsWith("0"))) return null;
  const [a, b, c, d] = parts.map(Number);
  if ([a, b, c, d].some((octet) => octet > 255)) return null;
  const isPrivate =
    a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  return isPrivate ? `${a}.${b}.${c}.${d}` : null;
}

/** A MAC address, or null: Demo Mode's masked one (`38:F9:D3:**:**:**`) is not one. */
export const macAddress = (text: string | null | undefined): string | null =>
  /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(text ?? "") ? text!.toUpperCase() : null;

export const isPort = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 65_535;

/** The ports Netfox opens as a page (`HTTPBannerScheme.browsableScheme`), the likeliest first. */
const WEB_PORTS: [port: number, scheme: Scheme][] = [
  [443, "https"],
  [80, "http"],
  [8443, "https"],
  [8080, "http"],
  [8123, "http"],
  [32400, "http"],
  [9091, "http"],
  [631, "http"],
  [3000, "http"],
  [4200, "http"],
  [5173, "http"],
  [8000, "http"],
  [8888, "http"],
  [9000, "http"],
];
export type Scheme = "http" | "https";
const USUAL: Record<Scheme, number> = { http: 80, https: 443 };

/** `http://192.168.1.9:8080`, or null for a host that is no private IPv4 address. */
export function webUrl(address: string | null | undefined, port: number, scheme: Scheme): string | null {
  const host = lanAddress(address);
  if (!host || !isPort(port)) return null;
  return `${scheme}://${host}${port === USUAL[scheme] ? "" : `:${port}`}`;
}

export type WebPage = { port: number; url: string };

/**
 * The pages a device may answer with, from the ports Netfox found open. A device never scanned
 * has none known: `null`, and not an empty list.
 */
export function webPages(address: string | null | undefined, openPorts: number[] | null): WebPage[] | null {
  if (openPorts === null) return null;
  return WEB_PORTS.filter(([port]) => openPorts.includes(port)).flatMap(([port, scheme]) => {
    const url = webUrl(address, port, scheme);
    return url ? [{ port, url }] : [];
  });
}

/** The page on one port, when it is a port that has one. `scheme` is what Netfox read there. */
export function webPage(address: string | null | undefined, port: number, scheme?: string | null): string | null {
  const known = scheme === "http" || scheme === "https" ? scheme : WEB_PORTS.find(([p]) => p === port)?.[1];
  return known ? webUrl(address, port, known) : null;
}

/** A user name `ssh` takes and no shell reads anything into: letters, digits, `.`, `_` and `-`, never `-` first. */
export const sshUser = (text: string | null | undefined): string | null => {
  const name = (text ?? "").trim();
  return /^[A-Za-z_][A-Za-z0-9._-]{0,63}$/.test(name) ? name : null;
};

/**
 * `ssh://user@192.168.1.9`, for the Mac's own handler of `ssh:` links (Terminal unless another app
 * took it), and the same as a command to copy. No shell runs either from here.
 */
export function ssh(address: string | null | undefined, user?: string | null) {
  const host = lanAddress(address);
  if (!host) return null;
  const name = sshUser(user);
  const target = name ? `${name}@${host}` : host;
  return { url: `ssh://${target}`, command: `ssh ${target}` };
}

/** Where this Mac itself answers on a port, as a page to open, and whether the port is one that has pages. */
export function localPage(port: number, listensOn: string): { url: string; isUsual: boolean } | null {
  const usual = WEB_PORTS.find(([p]) => p === port)?.[1];
  const url = localUrl(port, listensOn, usual ?? "http");
  return url ? { url, isUsual: usual !== undefined } : null;
}

function localUrl(port: number, listensOn: string, scheme: Scheme): string | null {
  if (!isPort(port)) return null;
  // bound to one address, `localhost` finds nothing there
  if (listensOn !== "loopback" && listensOn !== "everyInterface") return webUrl(listensOn, port, scheme);
  return `${scheme}://localhost${port === USUAL[scheme] ? "" : `:${port}`}`;
}
