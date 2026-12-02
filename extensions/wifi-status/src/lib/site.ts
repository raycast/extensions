import {
  digAnswer,
  getConnections,
  getPublicIp,
  getRoute,
  getTcpConnections,
  checkCaptive,
  httpStatus,
  measureMtu,
  resolvePins,
  systemAnswer,
} from "./collect";
import type { Exec } from "./exec";
import { wifiInterface } from "./fixes";
import { appDisplayName, isBrowser } from "./parse/lsof";
import { DEVTOOLS_STEP, RESTART_ROUTER } from "./copy";
import { countConnectionsTo, isLocalOnly, staysInside } from "./parse/netstat";
import { isIpv4, isIpv6 } from "./parse/ifconfig";
import type { CurlResult } from "./parse/curl";
import { rateAppConnections, rateHalfClosed, rateOpenConnections } from "./thresholds";
import type { CaptiveReading, ConnectionsReading, MtuReading, PublicIpReading, Tone } from "./types";

export interface SiteDns {
  system: string[];
  google: string[];
  cloudflare: string[];
  tone: Tone;
  /**
   * same; cdn (different addresses, but the site loaded over HTTPS: normal for big sites); different (no
   * address in common and the site didn't load); local (your DNS gives a private address); blocked (a sinkhole
   * answer); not-found; only-system-fails; unconfirmed (only your DNS answered).
   */
  finding: "same" | "cdn" | "different" | "local" | "blocked" | "not-found" | "only-system-fails" | "unconfirmed";
}

export interface SiteReport {
  host: string;
  at: number;
  dns: SiteDns;
  /** The addresses the request may go to (curl pinned to them with --resolve): your DNS's answers. Null: not asked. */
  address?: string[] | null;
  http: CurlResult & { tone: Tone };
  /** A site that should always load, to tell "this site" from "everything". */
  control: CurlResult;
  siteConnections: number;
  connections: ConnectionsReading | null;
  mtu: MtuReading | null;
  publicIp: PublicIpReading | null;
  gateway: string | null;
  /** Apple's login-page check during the website check (a hotel or café Wi-Fi in the way). */
  captive?: CaptiveReading | null;
}

export type SiteVerdictState =
  | "login-page"
  | "offline"
  | "table-full"
  | "dns-fails"
  | "site-refuses"
  | "site-unreachable"
  | "app-flooding"
  | "clean";

export interface SiteVerdict {
  state: SiteVerdictState;
  tone: Tone;
  headline: string;
  meaning: string;
  steps: string[];
}

/** "https://www.example.com/path?q" → "www.example.com"; null when it isn't a host name. */
export function normalizeHost(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;
  s = s
    .replace(/^[a-z]+:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  return isSafeTarget(s) ? s : null;
}

/**
 * A host name (labels of letters, digits and inner hyphens, no label starting or ending with "-") or an
 * IPv4 address. Nothing that dig, curl or ping could read as an option.
 */
export function isSafeTarget(s: string): boolean {
  if (s.length > 253) return false;
  const ipv4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  // All digits and dots: it must be a valid IPv4 address, not a "host name".
  if (/^[\d.]+$/.test(s)) return ipv4.test(s);
  const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
  if (!new RegExp(`^${label}(?:\\.${label})+$`, "i").test(s)) return false;
  // Never a hex or all-numeric name that tools read as an IP address ("0x7f.1" is 127.0.0.1).
  const labels = s.split(".");
  return !labels.some((l) => /^0x/i.test(l)) && /[a-z]/i.test(labels.at(-1)!);
}

/** This Mac, the local network, link-local or a local-only name: the AI tool never probes these. */
export function isPrivateTarget(host: string): boolean {
  return (isIpv4(host) && !isPublicAddress(host)) || /(^|\.)(local|lan|internal|home\.arpa|localhost)$/i.test(host);
}

/** An IPv6 address as eight 16-bit groups (an embedded IPv4 tail counts as two), or null. */
function ipv6Groups(ip: string): number[] | null {
  if (!isIpv6(ip)) return null;
  let s = ip.toLowerCase();
  const v4 = s.match(/(\d{1,3}(?:\.\d{1,3}){3})$/)?.[1];
  if (v4) {
    const [a, b, c, d] = v4.split(".").map(Number);
    s = s.slice(0, -v4.length) + `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = s.includes("::") ? s.split("::") : [s, null];
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === null ? 0 : 8 - left.length - right.length;
  if (fill < 0 || (tail === null && left.length !== 8)) return null;
  return [...left, ...Array(fill).fill("0"), ...right].map((g) => parseInt(g, 16));
}

/**
 * A public internet address: never this Mac (loopback), the local network (RFC 1918, ULA), link-local, carrier-grade
 * NAT (100.64/10), multicast, unspecified or reserved, in IPv4 or IPv6 (IPv4-mapped and NAT64 addresses are read
 * as the IPv4 inside). Anything that isn't an IP address is not public either.
 */
export function isPublicAddress(ip: string): boolean {
  const a = ip.trim().toLowerCase();
  if (isIpv4(a)) {
    const [first] = a.split(".").map(Number);
    // 0/8 (unspecified, "this network"), 224/4 multicast, 240/4 reserved and broadcast.
    return !(isLocalOnly(a) || staysInside(a) || first === 0 || first >= 224);
  }
  const g = ipv6Groups(a);
  if (!g) return false;
  const embedded = () => [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
  // ::ffff:a.b.c.d (mapped), ::a.b.c.d (compatible) and 64:ff9b::a.b.c.d (NAT64) carry an IPv4 address.
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) {
    // :: and ::1 are the unspecified and loopback addresses.
    if (g[5] === 0 && g[6] === 0 && g[7] <= 1) return false;
    return isPublicAddress(embedded());
  }
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return isPublicAddress(embedded());
  // fe80::/10 link-local, fec0::/10 site-local, fc00::/7 unique local, ff00::/8 multicast.
  return !((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xfe00) === 0xfc00 || g[0] >= 0xff00);
}

/** Refused by a check that may only reach public websites (the AI tool): the name points at a local address. */
export class PrivateAddressError extends Error {
  constructor(
    readonly host: string,
    readonly address: string,
  ) {
    super(`${host} points to a local address (${address}).`);
    this.name = "PrivateAddressError";
  }
}

export interface CheckSiteOptions {
  /**
   * Refuse when any DNS answer is not a public address (the AI tool). The main view lets you check a host on
   * your own network that you typed yourself; nothing ever follows a redirect there.
   */
  publicOnly?: boolean;
  /** Your system resolver's lookup, IPv4 (tests replace it). */
  lookup?: (host: string) => Promise<string[]>;
  /** Your system resolver's lookup, IPv4 and IPv6, for the request itself. Defaults to `lookup` when that is set. */
  lookupAll?: (host: string) => Promise<string[]>;
}

/** Answers that only a blocking DNS gives (a sinkhole), never a real host, not even an intranet one. */
const SINKHOLE = /^(0\.0\.0\.0|127\.|::1?$)/;
/** Private (RFC 1918) addresses: a company or VPN intranet, or a local override. Information, not a block. */
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

export function compareDns(
  system: string[],
  google: string[],
  cloudflare: string[],
): Pick<SiteDns, "tone" | "finding"> {
  const publicAnswers = new Set([...google, ...cloudflare]);
  if (!system.length && !google.length && !cloudflare.length) return { tone: "red", finding: "not-found" };
  if (!system.length) return { tone: "red", finding: "only-system-fails" };
  // Only a sinkhole answer (0.0.0.0, 127.x, ::) is a block.
  if (system.some((ip) => SINKHOLE.test(ip)) && ![...publicAnswers].some((ip) => SINKHOLE.test(ip)))
    return { tone: "red", finding: "blocked" };
  // Only your DNS answered (Google and Cloudflare didn't): nothing to compare with, so not "the same".
  if (!publicAnswers.size) return { tone: "grey", finding: "unconfirmed" };
  // A private address where the public resolvers give public ones: split-horizon DNS (intranet, VPN).
  if (system.some((ip) => PRIVATE.test(ip)) && ![...publicAnswers].some((ip) => PRIVATE.test(ip)))
    return { tone: "grey", finding: "local" };
  // CDNs hand out different addresses per resolver: only answers with nothing in common count, and only
  // until the site loads (checkSite turns this into "cdn" then).
  if (!system.some((ip) => publicAnswers.has(ip))) return { tone: "orange", finding: "different" };
  return { tone: "green", finding: "same" };
}

/** Different addresses, but the site loaded over HTTPS (curl checked the certificate): a CDN, not a filter. */
export function settleDns(dns: SiteDns, http: CurlResult): SiteDns {
  return dns.finding === "different" && http.status !== null && http.status < 400
    ? { ...dns, tone: "green", finding: "cdn" }
    : dns;
}

export function rateHttp(r: CurlResult): Tone {
  if (r.timedOut || r.status === null) return "red";
  if (r.status === 403 || r.status === 429) return "red";
  if (r.status >= 500) return "orange";
  if (r.status >= 400 && r.status !== 404) return "orange";
  // The check doesn't follow redirects: a 3xx answer means the site answers.
  return "green";
}

/** A redirect answer (3xx): the site answers, and sends the request on elsewhere. */
export const isRedirect = (status: number | null): status is number => status !== null && status >= 300 && status < 400;

const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;

export async function checkSite(
  exec: Exec,
  host: string,
  onStep: (step: string) => void = () => undefined,
  options: CheckSiteOptions = {},
): Promise<SiteReport> {
  onStep("Looking up the address (your DNS, Google, Cloudflare)…");
  // An IP address needs no lookup: nothing to compare.
  const literal = IPV4_LITERAL.test(host);
  const lookup = options.lookup ?? ((name: string) => systemAnswer(name));
  const [system, google, cloudflare] = literal
    ? [[host], [host], [host]]
    : await Promise.all([
        lookup(host).catch(() => [] as string[]),
        digAnswer(exec, host, "8.8.8.8"),
        digAnswer(exec, host, "1.1.1.1"),
      ]);
  // The AI tool reaches public websites only: no answer may point into this Mac or the local network.
  if (options.publicOnly) {
    const local = [...system, ...google, ...cloudflare].find((ip) => !isPublicAddress(ip));
    if (local) throw new PrivateAddressError(host, local);
  }
  let dns: SiteDns = { system, google, cloudflare, ...compareDns(system, google, cloudflare) };

  // The request goes to the addresses your DNS gives (what the browser uses), IPv4 and IPv6, pinned with --resolve
  // so curl can't look the name up again and land elsewhere, and still falls back between them. No answer from
  // your DNS: the browser couldn't connect either. `system` stays IPv4 only: it is compared with dig's A answers.
  const both = literal
    ? [host]
    : await (options.lookupAll ?? options.lookup ?? ((name: string) => systemAnswer(name, 0)))(host).catch(
        () => system,
      );
  const usable = [...new Set([...both, ...system])].filter((ip) => isIpv4(ip) || isIpv6(ip));
  if (options.publicOnly) {
    const local = usable.find((ip) => !isPublicAddress(ip));
    if (local) throw new PrivateAddressError(host, local);
  }
  // IPv4 first (most reliable), then IPv6.
  const pinned = [...usable.filter(isIpv4), ...usable.filter((ip) => !isIpv4(ip))];
  const address = pinned.length ? pinned : null;
  onStep(`Loading https://${host}…`);
  const [http, control, captive] = await Promise.all([
    address
      ? httpStatus(exec, `https://${host}/`, literal ? undefined : { host, addresses: address })
      : Promise.resolve<CurlResult>({ status: null, timeMs: null, remoteIp: null, timedOut: false, error: "dns" }),
    httpStatus(exec, "https://www.apple.com/library/test/success.html"),
    checkCaptive(exec).catch(() => null),
  ]);
  dns = settleDns(dns, http);

  onStep("Counting connections…");
  const [rows, connections] = await Promise.all([
    getTcpConnections(exec).catch(() => []),
    getConnections(exec).catch(() => null),
  ]);
  const siteConnections = countConnectionsTo(rows, [
    ...new Set([...system, ...google, ...cloudflare, ...(http.remoteIp ? [http.remoteIp] : [])]),
  ]);

  onStep("Testing the packet size (MTU) and your public IP…");
  const [mtu, publicIp, route] = await Promise.all([
    measureMtu(exec).catch(() => null),
    getPublicIp(exec).catch(() => null),
    wifiInterface(exec)
      .then((iface) => getRoute(exec, iface))
      .catch(() => ({ gateway: null, interface: null })),
  ]);

  return {
    host,
    at: Date.now(),
    dns,
    address,
    http: { ...http, tone: rateHttp(http) },
    control,
    siteConnections,
    connections,
    mtu,
    publicIp,
    gateway: route.gateway,
    captive,
  };
}

/** The article's logic: a full connection table, one app flooding it, or nothing local to blame. */
export function siteVerdict(r: SiteReport): SiteVerdict {
  const c = r.connections;
  const top = c?.topApps[0];
  const macFlooded = c !== null && rateOpenConnections(c.total) !== "green" && rateHalfClosed(c.halfClosed) !== "green";
  const culprit = top && rateAppConnections(top.count) !== "green" ? appDisplayName(top.app) : null;
  const browser = Boolean(top && isBrowser(top.app));
  // Offline only when nothing at all answered: Google's or Cloudflare's DNS answer proves the line works.
  const nothingAnswers =
    r.control.status === null && r.http.status === null && !r.dns.google.length && !r.dns.cloudflare.length;
  // A full table: names resolve (your DNS answered), but new connections time out everywhere.
  const bothTimedOut = r.http.timedOut && r.control.timedOut;
  // apple.com loaded (any answer below 400): only then may the copy say "your connection works".
  const controlWorks = r.control.status !== null && r.control.status < 400;
  const redirect = isRedirect(r.http.status);
  const target = r.http.redirectHost && r.http.redirectHost !== r.host ? ` to ${r.http.redirectHost}` : "";

  // A login page answers for everything: name it first, before any DNS or site wording.
  if (r.captive?.portal) {
    return {
      state: "login-page",
      tone: "red",
      headline: "This network needs you to log in first.",
      meaning: `A login or terms page (hotel, café, train or airport Wi-Fi) answers instead of ${r.host} and other sites. Nothing loads until you accept it.`,
      steps: ["Open the login page.", "Accept the terms or sign in.", `Check ${r.host} again.`],
    };
  }
  if (nothingAnswers) {
    return {
      state: "offline",
      tone: "red",
      headline: "Nothing loads: no connection from this Mac.",
      meaning: `Neither ${r.host} nor apple.com answered, and no DNS server did either, so the problem isn't this website. The connection itself is down.`,
      steps: ["Open Wi-Fi Status to see where the connection breaks.", RESTART_ROUTER],
    };
  }
  // A full connection (NAT) table drops new connections to every site: they time out, though names resolve.
  // It never shows as HTTP 403, and one site's connections can't fill a table of thousands of entries.
  if (bothTimedOut && macFlooded && r.dns.system.length > 0) {
    return {
      state: "table-full",
      tone: "red",
      headline: "New connections time out everywhere: your router's connection table may be full.",
      meaning: `Neither ${r.host} nor apple.com answered, and this Mac alone holds ${c!.total} internet connections (${c!.halfClosed} of them closing). Your router tracks the connections of every device in one table of limited size; when it is full, new connections fail until old ones expire.`,
      steps: [
        browser
          ? `Close tabs you don't need in ${culprit ?? "the browser"}, or quit and reopen it.`
          : culprit
            ? `Quit ${culprit} (it holds the most connections).`
            : "Quit the app with the most connections (see 4).",
        RESTART_ROUTER,
        browser ? DEVTOOLS_STEP : "Try again.",
      ],
    };
  }
  // Neither the site nor apple.com answered: it isn't this website. Before any DNS wording (a portal or dead DNS
  // answers oddly). A site that answers (any HTTP status) never gets this verdict, whatever apple.com did.
  if (r.control.status === null && r.http.status === null) {
    return {
      state: "site-unreachable",
      tone: "orange",
      headline: "Websites don't answer, though names are found.",
      meaning: `Neither ${r.host} nor apple.com answered, but Google's or Cloudflare's DNS did, so the line works. Connections to websites don't get through: a login page, a filter or firewall on this network, or the router.`,
      steps: [
        "Open any website in the browser in case the network needs a login.",
        "Open Wi-Fi Status to see where the connection breaks.",
        RESTART_ROUTER,
      ],
    };
  }
  // The name doesn't resolve (blocked, unknown, or pointed at a local address): DNS, not the site or the router.
  if (r.http.status === null && ["not-found", "only-system-fails", "blocked", "local"].includes(r.dns.finding)) {
    const f = r.dns.finding;
    return {
      state: "dns-fails",
      tone: "red",
      headline:
        f === "blocked"
          ? "Your DNS blocks this website."
          : f === "not-found"
            ? "No DNS server finds this website's name."
            : f === "local"
              ? "Your DNS points this name to a local address."
              : "Your DNS can't find this website.",
      meaning:
        f === "blocked"
          ? `Your DNS answers ${r.host} with a blocking address, so the browser never reaches it. Filters (parental control, ad blockers, company networks) do this.`
          : f === "not-found"
            ? `Neither your DNS, Google nor Cloudflare returned an address for ${r.host}. Check the spelling.`
            : f === "local"
              ? `Your DNS answers ${r.host} with an address on a local network (a company or VPN intranet, or a local override), and nothing answers there.`
              : `Google and Cloudflare know ${r.host}, but your DNS doesn't answer for it.`,
      steps:
        f === "not-found"
          ? ["Check the spelling of the address.", "Try the address with or without www."]
          : [
              "Compare resolvers (Compare and Switch DNS) and switch to one that answers.",
              "Flush the DNS cache.",
              "Try the site again.",
            ],
    };
  }
  // 403 and 429 come from the website itself, not from your router.
  if (r.http.status === 403 || r.http.status === 429) {
    return {
      state: "site-refuses",
      tone: "red",
      headline:
        r.http.status === 403
          ? "The website refused this check (HTTP 403)."
          : "The website refused this check: too many requests (HTTP 429).",
      meaning: `${r.host} answered "${r.http.status === 403 ? "403 Forbidden" : "429 Too Many Requests"}" to this check's request. That comes from the website itself: its firewall, rate limiting or bot protection, or the reputation of your public IP (which a provider may share between many customers). Confirm in your browser.${controlWorks ? " Other sites load, so your connection works." : ""}`,
      steps: [
        "Try the site on mobile data (phone hotspot), or with a VPN or iCloud Private Relay: if it loads there, the site refuses this network's public IP.",
        "Check your public IP's reputation (Check IP Reputation, ⌘K): shared or carrier addresses often carry other people's history.",
        `Wait a while (rate limits expire); if it keeps refusing you, contact ${r.host} with your public IP (see 6). A router restart only helps if your provider gives you a new public IP when it reconnects.`,
      ],
    };
  }
  if (r.http.tone !== "green") {
    const status = r.http.status;
    const err = r.http.error;
    // Worded from what happened: no answer, a certificate failure, a refusal, a server error.
    const headline =
      status === null
        ? err === "tls"
          ? "This website's secure connection fails."
          : err === "refused"
            ? "This website refuses the connection."
            : "Only this website doesn't answer."
        : status >= 500
          ? `This website has a problem (HTTP ${status}).`
          : status >= 300 && status < 400
            ? "This website keeps redirecting."
            : status === 401
              ? "This website asks for a login (HTTP 401)."
              : `This website turns the request away (HTTP ${status}).`;
    const why =
      status === null
        ? err === "tls"
          ? "The security certificate check failed: a network filter or login page intercepting HTTPS, a wrong date and time on this Mac, or a problem with the site's certificate."
          : err === "refused"
            ? "Its server turned the connection down: it may be down, or it doesn't serve HTTPS."
            : "The site may be down, or something on the way drops connections to it."
        : status >= 500
          ? "The site's server reports an error: it is likely down or overloaded right now."
          : "The site answered but won't show the page to this request.";
    return {
      state: "site-unreachable",
      tone: "orange",
      headline,
      meaning: `${controlWorks ? "apple.com loads, so your connection works, but " : ""}${r.host} ${r.http.timedOut ? "didn't answer within 10 seconds" : status === null ? "didn't give a page" : `answered HTTP ${status}`}. ${why}`,
      steps:
        status !== null
          ? // The site itself answered: nothing on this network to restart.
            [
              "Wait a while and try again.",
              "Check whether the site is down for everyone (its status page or social media).",
            ]
          : err === "tls"
            ? [
                "Check that this Mac's date and time are set automatically (System Settings, General, Date & Time).",
                "Open the site in the browser and read its certificate warning; try mobile data to see whether this network intercepts it.",
                "If it fails everywhere, the site's certificate is the problem: tell the site.",
              ]
            : r.dns.finding === "different"
              ? [
                  "Your DNS answers differently from Google's: switch DNS (Compare and Switch DNS) and try again.",
                  "Try the site on mobile data (phone hotspot): if it loads there, it's this network.",
                  "Check whether the site is down for everyone (its status page or social media).",
                ]
              : [
                  "Try the site on mobile data (phone hotspot): if it loads there, it's this network.",
                  `${DEVTOOLS_STEP.replace("and reload", `and reload ${r.host}`)}`,
                  "Check whether the site is down for everyone (its status page or social media).",
                ],
    };
  }
  if (culprit && top) {
    return {
      state: "app-flooding",
      // Connection counts are information only: the site loads, so this is a note, not a problem.
      tone: "blue",
      headline: `${r.host} loads. ${culprit} holds ${top.count} connections.`,
      meaning: `${r.host} loads. ${culprit} holds ${top.count} connections, more than any other app here. If websites start failing at times, that app is the first to look at.`,
      steps: browser
        ? ["Close tabs you don't need, or quit and reopen the browser.", DEVTOOLS_STEP, "Try the site again."]
        : [`Quit ${culprit}, or restart it.`, "Try the site again."],
    };
  }
  return {
    state: "clean",
    // The site loads: green, unless your DNS gives addresses nobody else does (an MTU note stays on its row).
    tone: ["green", "grey"].includes(r.dns.tone) ? "green" : "orange",
    headline: redirect ? `${r.host} answers from this Mac with a redirect.` : `${r.host} loads from this Mac.`,
    meaning: redirect
      ? `${r.host} answers with a redirect (HTTP ${r.http.status}${target}), so it is reachable from this Mac. This check doesn't follow redirects. If the page still fails in your browser, the problem is in the browser (extensions, cache), in the page itself or at the address it redirects to.`
      : `${r.host} answered normally (HTTP ${r.http.status}). If it still fails in your browser, the problem is in the browser (extensions, cache) or in the page itself.`,
    steps: [
      "Reload with the cache bypassed (⌘⇧R in Chrome and Firefox, ⌥⌘R in Safari).",
      "Try a private window to rule out extensions.",
      `Still slow or broken? ${DEVTOOLS_STEP}`,
    ],
  };
}

/** The curl command the check runs for the site, to paste into Terminal: no redirects followed, pinned address. */
export function siteCurlCommand(r: Pick<SiteReport, "host" | "address">): string {
  const pin =
    r.address?.length && !(r.address.length === 1 && r.address[0] === r.host)
      ? // Quoted: zsh would read an IPv6 address's brackets as a file pattern ("no matches found").
        resolvePins(r.host, r.address)
          .map((arg) => `'${arg.replace(/'/g, "'\\''")}'`)
          .join(" ") + " "
      : "";
  return `curl -s -o /dev/null -w '%{http_code}\\n' -A Mozilla/5.0 --max-time 10 ${pin}https://${r.host}/`;
}

/** The same content as the old script's output file, for pasting into an AI chat or a support ticket. */
export function siteReportMarkdown(r: SiteReport): string {
  const v = siteVerdict(r);
  const c = r.connections;
  const lines = [
    `# Website check: ${r.host}`,
    `Checked ${new Date(r.at).toISOString().replace("T", " ").slice(0, 16)} UTC from macOS with Wi-Fi Status.`,
    "",
    `**Verdict:** ${v.headline} ${v.meaning}`,
    "",
    "## 1. DNS",
    `- System resolver: ${r.dns.system.join(", ") || "no answer"}`,
    `- Google 8.8.8.8: ${r.dns.google.join(", ") || "no answer"}`,
    `- Cloudflare 1.1.1.1: ${r.dns.cloudflare.join(", ") || "no answer"}`,
    `- Finding: ${r.dns.finding}`,
    "## 2. HTTP",
    `- https://${r.host}/: ${r.http.status ?? (r.http.timedOut ? "timeout" : "no answer")}${r.http.timeMs ? ` in ${r.http.timeMs} ms` : ""}${isRedirect(r.http.status) ? `, a redirect${r.http.redirectHost ? ` to ${r.http.redirectHost}` : ""} (not followed)` : ""}`,
    `- Control (apple.com): ${r.control.status ?? "no answer"}`,
    "## 3. Connections to this site",
    `- ${r.siteConnections}`,
    "## 4. Connections on this Mac",
    `- Total: ${c?.total ?? "–"}, half-closed: ${c?.halfClosed ?? "–"}`,
    `- Top apps: ${
      c?.topApps
        .slice(0, 5)
        .map((a) => `${a.app} (${a.count})`)
        .join(", ") || "–"
    }`,
    "## 5. MTU",
    `- 1500 bytes: ${
      !r.mtu || r.mtu.state === "unknown"
        ? "not measured"
        : r.mtu.passes
          ? "passes"
          : r.mtu.state === "reported"
            ? `too big for this line (a router reported MTU ${r.mtu.reported ?? "unknown"})`
            : r.mtu.state === "local-limit"
              ? `limited by this Mac's own interface (VPN), largest ${r.mtu.largest ?? "unknown"} bytes`
              : `big packets vanish without an error (black hole), largest ${r.mtu.largest ?? "unknown"} bytes`
    }`,
    "## 6. Provider",
    `- ${r.publicIp?.provider ?? "–"} (public IP left out on purpose; Check a Website shows it in row 6)`,
    "## Commands you can run yourself in Terminal (paste the output)",
    `- DNS, yours and Google's: dig +short ${r.host}  and  dig +short @8.8.8.8 ${r.host}`,
    `- The site's answer: ${siteCurlCommand(r)}`,
    "- Connections on this Mac: netstat -an -p tcp | grep -c ESTABLISHED  and  netstat -an -p tcp | grep -cE 'TIME_WAIT|CLOSE_WAIT'",
    "- Apps with the most connections: lsof -i -n -P | awk 'NR>1 {print $1}' | sort | uniq -c | sort -rn | head -5",
    "- Full-size packets: ping -D -s 1472 -c 1 8.8.8.8",
    `Question: ${v.state === "clean" ? `${r.host} loads in this check; why might it still fail in my browser?` : v.state === "offline" ? "Nothing loads on this network: what should I check first?" : `Why does ${r.host} not load on this network, and what should I change?`}`,
  ];
  return lines.filter((l) => l !== "").join("\n");
}

/**
 * The search text looks like a website ("github.com", "https://example.org/page"): a host name with a dot and
 * a top-level domain of letters, or an IPv4 address. Returns the host to check, or null.
 */
export function domainFromSearch(text: string): string | null {
  const t = text.trim();
  if (!t || /\s/.test(t)) return null;
  const host = normalizeHost(t);
  if (!host) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return host;
  return /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host) ? host : null;
}
