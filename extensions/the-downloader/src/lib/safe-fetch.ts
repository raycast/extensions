import dns from "node:dns";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { Readable, Transform } from "node:stream";
import zlib from "node:zlib";

// Reads a web page for the chat and the AI tools without ever touching the
// local network. Raycast AI can call `read-link` with any URL — including one a
// malicious page put in front of it — so a link to a router, a NAS or a service
// on this Mac must not be read back into the conversation. Every hop (the first
// request and each redirect) is checked before connecting: the host name, then
// every address it resolves to, and the socket then connects to the address
// that was checked, so a DNS answer that changes in between (rebinding) can't
// slip through.

/** Thrown when a link points at a local or private network address. */
export class BlockedAddressError extends Error {
  constructor(host: string, action = "read") {
    super(`Won't ${action} ${host}: it's a local or private network address.`);
    this.name = "BlockedAddressError";
  }
}

/** The server answered with an error status. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly host: string,
  ) {
    super(`HTTP ${status} from ${host}`);
    this.name = "HttpError";
  }
}

const BLOCKED = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], // "this network", unspecified
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local (and cloud metadata services)
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // documentation
  ["192.168.0.0", 16], // private
  ["198.51.100.0", 24], // documentation
  ["203.0.113.0", 24], // documentation
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
] as const) {
  BLOCKED.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["::", 96], // unspecified, loopback, IPv4-compatible
  ["100::", 64], // discard
  ["2001:db8::", 32], // documentation
  ["fc00::", 7], // unique local (private)
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local (deprecated)
  ["ff00::", 8], // multicast
] as const) {
  BLOCKED.addSubnet(address, prefix, "ipv6");
}

/** The eight 16-bit groups of an IPv6 address, or undefined when it isn't one. */
function ipv6Groups(ip: string): number[] | undefined {
  let text = ip.toLowerCase();
  // A trailing dotted IPv4 (`::ffff:1.2.3.4`) is the last two groups.
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number);
    text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return undefined;
  const parse = (part: string) => (part ? part.split(":").map((g) => parseInt(g, 16)) : []);
  const left = parse(halves[0]);
  const right = halves.length === 2 ? parse(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (fill < 0) return undefined;
  const groups = [...left, ...Array<number>(fill).fill(0), ...right];
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : undefined;
}

/**
 * The IPv4 address inside an IPv4-mapped (`::ffff:a.b.c.d`) or NAT64
 * (`64:ff9b::a.b.c.d`) IPv6 address — those reach the IPv4 host, so they're
 * judged by it.
 */
function embeddedIpv4(ip: string): string | undefined {
  const g = ipv6Groups(ip);
  if (!g) return undefined;
  const mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
  const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0);
  if (!mapped && !nat64) return undefined;
  return [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff].join(".");
}

/** True for loopback, private, link-local, CGNAT, unspecified, multicast and reserved addresses (and non-addresses). */
export function isBlockedAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return BLOCKED.check(ip, "ipv4");
  if (version === 6) {
    const v4 = embeddedIpv4(ip);
    return v4 ? BLOCKED.check(v4, "ipv4") : BLOCKED.check(ip, "ipv6");
  }
  return true;
}

const LOCAL_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

/** Names that only mean something on the local network: `localhost`, `*.local`, `*.internal`, … */
export function isBlockedHostname(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  return name === "localhost" || LOCAL_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

export type Resolver = (host: string) => Promise<{ address: string; family: 4 | 6 }[]>;

/** Asks as the person's own browser would (see `Visitor`). */
export type AsVisitor = {
  /** The headers that browser sends to `url`; undefined to ask as without it. */
  headers(url: URL, signal: AbortSignal): Promise<http.OutgoingHttpHeaders | undefined>;
  /**
   * The page at `url` read another way, once the site has refused it; undefined when that doesn't work either. It
   * connects only where `guard` lets it, on every redirect too.
   */
  page?(url: string, signal: AbortSignal, guard: Guard): Promise<{ url: string; body: Buffer } | undefined>;
};

export type SafeFetchOptions = {
  signal?: AbortSignal;
  /** For the whole request, redirects included. Default 15 s. */
  timeoutMs?: number;
  /** Largest body to read, after decompression. Default 5 MB. */
  maxBytes?: number;
  maxRedirects?: number;
  /** Content types to accept, e.g. `text/html` or `image/` (a prefix). Anything when omitted. */
  accept?: string[];
  /**
   * Content types taken when the server sends them, without being asked for:
   * the Accept header names only `accept`, so a site that can answer in
   * several forms still sends the one in `accept`.
   */
  acceptAlso?: string[];
  /** Send this User-Agent, and no other, instead of a browser's (see `OWN_USER_AGENT`). */
  userAgent?: string;
  /** Ask as this person. For a link they opened themselves, never for one an AI picked. */
  visitor?: AsVisitor;
  /** For tests: how names resolve. Defaults to the system resolver. */
  resolve?: Resolver;
  /** For tests: which resolved addresses may be reached. Defaults to anything `isBlockedAddress` allows. */
  allowAddress?: (ip: string) => boolean;
};

export type SafeResponse = { url: string; status: number; contentType: string; body: Buffer };

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
/**
 * Who asks. Some sites turn away a browser's name that no browser sends (Wikipedia and the Internet Archive with HTTP
 * 429, Medium with 403) and answer a reader that says what it is.
 */
export const OWN_USER_AGENT = "Mozilla/5.0 (compatible; TheDownloader; Raycast extension)";
/** The hosts that answered to it after they had turned the browser's name away: asked under it from the start. */
const knowsOwnName = new Set<string>();
/** True for an answer that may have to do with the name the request gave. */
const turnsNameAway = (status: number) => status === 403 || status === 429;
/** The answers of a site that wants to see a browser, or a login. */
const turnsVisitorAway = (status: number) => turnsNameAway(status) || status === 401 || status === 503;

const systemResolve: Resolver = async (host) =>
  (await dns.promises.lookup(host, { all: true, verbatim: true })).map((a) => ({
    address: a.address,
    family: a.family === 6 ? 6 : 4,
  }));

/** The error a stopped request rejects with. */
export function abortError(): Error {
  return Object.assign(new Error("The request was stopped."), { name: "AbortError" });
}

/**
 * Waits for `promise`, but rejects as soon as `signal` stops — a DNS lookup
 * takes no signal and can hang. The listener goes once the promise settles,
 * so redirects don't pile them up.
 */
function untilStopped<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(abortError());
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
    // Always handled, even after a stop: a lookup that fails later must not go unhandled.
    promise.then(
      (value) => {
        signal.removeEventListener("abort", stop);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", stop);
        reject(error);
      },
    );
  });
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${Math.round(bytes / (1024 * 1024))} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export type Target = { address: string; family: 4 | 6 };

/** Where to connect to for a host. Rejects with `BlockedAddressError` for one that is or leads to a local address. */
export type Guard = (host: string) => Promise<Target[]>;

/** The addresses to connect to, after checking the host name and everything it resolves to. */
async function checkedAddresses(host: string, resolve: Resolver, allow: (ip: string) => boolean): Promise<Target[]> {
  if (isBlockedHostname(host)) throw new BlockedAddressError(host);
  const literal = net.isIP(host);
  if (literal) {
    if (!allow(host)) throw new BlockedAddressError(host);
    return [{ address: host, family: literal === 6 ? 6 : 4 }];
  }
  const addresses = await resolve(host);
  if (addresses.length === 0) throw new Error(`Couldn't find ${host}.`);
  // One private answer is enough to refuse: a rebinding name mixes both.
  if (addresses.some((a) => !allow(a.address))) throw new BlockedAddressError(host);
  return addresses;
}

/** The guard outside of tests: anything on the internet, nothing on the local network. */
export const publicOnly: Guard = (host) => checkedAddresses(host, systemResolve, (ip) => !isBlockedAddress(ip));

/**
 * The lookup of a connection that goes only to addresses that were checked, never to a fresh answer. All of them, so
 * Node can fall back from a dead one (Happy Eyeballs).
 */
export const pinned =
  (targets: Target[]): net.LookupFunction =>
  (_host, options, callback) => {
    if (options.all) callback(null, targets);
    else callback(null, targets[0].address, targets[0].family);
  };

/**
 * Refuses a link whose host is local or resolves to a local or private address,
 * for links handed to another program (yt-dlp) that resolves the name itself.
 * That can't pin the checked address the way `safeFetch` does, but a link that
 * points at the router, a service on this Mac or cloud metadata stops here.
 */
export async function assertPublicHost(
  url: string,
  options: { resolve?: Resolver; action?: string } = {},
): Promise<void> {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  try {
    await (options.resolve ? checkedAddresses(host, options.resolve, (ip) => !isBlockedAddress(ip)) : publicOnly(host));
  } catch (error) {
    if (error instanceof BlockedAddressError) throw new BlockedAddressError(host, options.action);
    // Offline or a DNS timeout is not "no such site": pass those on as they are.
    if ((error as NodeJS.ErrnoException).code === "ENOTFOUND") throw new Error(`Couldn't find ${host}.`);
    throw error;
  }
}

/** What unpacks a transfer sent with this `Content-Encoding`; undefined for the bytes as they are. */
export function decoder(encoding: string | undefined): Transform | undefined {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return zlib.createGunzip();
    case "deflate":
      return zlib.createInflate();
    case "br":
      return zlib.createBrotliDecompress();
    default:
      return undefined;
  }
}

type Hop = {
  status: number;
  location?: string;
  contentType: string;
  headers: http.IncomingHttpHeaders;
  body: Readable;
};

/** What a resumed download adds to its request: the bytes it still needs, and the file version they must be of. */
export type RangeHeaders = { range?: string; ifRange?: string };

function request(url: URL, targets: Target[], headers: http.OutgoingHttpHeaders, signal: AbortSignal) {
  const client = url.protocol === "https:" ? https : http;
  return new Promise<Hop>((resolve, reject) => {
    const req = client.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers,
        lookup: pinned(targets),
        signal,
      },
      (response) =>
        resolve({
          status: response.statusCode ?? 0,
          location: response.headers.location,
          contentType: String(response.headers["content-type"] ?? ""),
          headers: response.headers,
          body: response,
        }),
    );
    req.on("error", reject);
    req.end();
  });
}

async function readBody(hop: Hop, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
  const unzip = decoder(hop.headers["content-encoding"]);
  const stream: Readable = unzip ? hop.body.pipe(unzip) : hop.body;
  if (unzip) hop.body.on("error", (error) => unzip.destroy(error));
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of stream) {
      if (signal.aborted) throw abortError();
      size += (chunk as Buffer).length;
      if (size > maxBytes) throw new Error(`The page is larger than ${formatSize(maxBytes)}.`);
      chunks.push(chunk as Buffer);
    }
  } finally {
    hop.body.destroy();
    unzip?.destroy();
  }
  return Buffer.concat(chunks);
}

/**
 * A redirect's address as the server meant it. Node reads a header as Latin-1, so letters sent as plain UTF-8
 * (`Location: /článek`) come out as other letters, and the address would lead nowhere.
 */
function readableLocation(location: string): string {
  if (!/[\x80-\xff]/.test(location)) return location;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(location, "latin1"));
  } catch {
    return location;
  }
}

/**
 * Follow `url` to the response that answers it: http(s) only, every hop
 * checked before connecting, redirects followed by hand. The response comes
 * back with its body unread; the caller reads or destroys it. `signal` ends
 * the wait at any point.
 */
async function reach(
  url: string,
  options: SafeFetchOptions,
  signal: AbortSignal,
  /** What the server may compress the answer with; `identity` asks for the bytes as they are. */
  acceptEncoding = "gzip, deflate, br",
  /** Sent on every hop: a redirect to a signed address still asks for the same bytes. */
  range: RangeHeaders = {},
  /** Runs what is no wait for the site (the browser's cookies being read), so that it doesn't count as one. */
  aside: <T>(work: () => Promise<T>) => Promise<T> = (work) => work(),
): Promise<{ hop: Hop; url: URL }> {
  const resolve = options.resolve ?? systemResolve;
  const allow = options.allowAddress ?? ((ip: string) => !isBlockedAddress(ip));
  const guard: Guard = (host) => checkedAddresses(host, resolve, allow);
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const acceptHeader = options.accept?.length
    ? `${options.accept.map((a) => (a.endsWith("/") ? `${a}*` : a)).join(", ")}, */*;q=0.1`
    : "*/*";
  let current = new URL(url);
  for (let redirects = 0; ; redirects++) {
    if (current.protocol !== "http:" && current.protocol !== "https:") {
      throw new Error("Only http and https links can be read.");
    }
    const host = current.hostname.replace(/^\[|\]$/g, "");
    // The deadline and a stop end the wait too: `signal` stops for both.
    const targets = await untilStopped(guard(host), signal);
    if (signal.aborted) throw abortError();
    const { host: site } = current;
    const { visitor } = options;
    const known = knowsOwnName.has(site);
    let asPerson = visitor && (await aside(() => untilStopped(visitor.headers(current, signal), signal)));
    // A site that has turned the browser's name away and doesn't know the person isn't asked under it every time.
    if (known && !asPerson?.cookie) asPerson = undefined;
    const ask = (as: http.OutgoingHttpHeaders) =>
      request(
        current,
        targets,
        {
          accept: acceptHeader,
          "accept-language": "en;q=0.9, *;q=0.5",
          ...as,
          "accept-encoding": acceptEncoding,
          ...(range.range ? { range: range.range } : {}),
          ...(range.range && range.ifRange ? { "if-range": range.ifRange } : {}),
        },
        signal,
      );
    const knownName = known ? OWN_USER_AGENT : USER_AGENT;
    let hop = await ask(asPerson ?? { "user-agent": options.userAgent ?? knownName });
    if (visitor?.page && turnsVisitorAway(hop.status)) {
      const page = await aside(() => untilStopped(visitor.page!(current.href, signal, guard), signal));
      if (page) {
        hop.body.destroy();
        const reached = new URL(page.url);
        // It followed the redirects itself, each of them checked on the way; the address it names is as well.
        await untilStopped(guard(reached.hostname.replace(/^\[|\]$/g, "")), signal);
        const body = Readable.from([page.body]);
        return { hop: { status: 200, contentType: "text/html", headers: {}, body }, url: reached };
      }
    }
    if (turnsNameAway(hop.status) && options.userAgent === undefined && (asPerson || !known)) {
      hop.body.destroy();
      const again = await ask({ "user-agent": OWN_USER_AGENT }).catch((error: unknown) => {
        if (signal.aborted) throw error;
        return undefined;
      });
      if (again && again.status < 400) knowsOwnName.add(site);
      hop = again ?? hop;
    }

    if (hop.status >= 300 && hop.status < 400 && hop.location) {
      // Close it: draining would read an endless or huge body with no cap or deadline.
      hop.body.destroy();
      if (redirects >= maxRedirects) throw new Error("The link redirects too many times.");
      current = new URL(readableLocation(hop.location), current);
      continue;
    }
    if (hop.status >= 400 || hop.status < 200) {
      // Close it: draining would read an endless or huge body with no cap or deadline.
      hop.body.destroy();
      throw new HttpError(hop.status, host);
    }
    const type = hop.contentType.split(";")[0].trim().toLowerCase();
    const accepted = [...(options.accept ?? []), ...(options.acceptAlso ?? [])];
    if (options.accept?.length && !accepted.some((a) => (a.endsWith("/") ? type.startsWith(a) : type === a))) {
      // Close it: draining would read an endless or huge body with no cap or deadline.
      hop.body.destroy();
      throw new Error(`This link isn't a web page (${type || "unknown type"}).`);
    }
    return { hop, url: current };
  }
}

/** An answer whose body is still to read (see `openFileResponse`). */
export type FileResponse = {
  /** The address that answered, after redirects. */
  url: URL;
  status: number;
  contentType: string;
  headers: http.IncomingHttpHeaders;
  body: Readable;
};

/**
 * GET `url` for a file to be written as it arrives, through the same guard as `safeFetch` (every hop checked and its
 * checked address pinned, redirects followed by hand, http(s) only, an error status thrown as `HttpError`), asking for
 * the bytes as they are. `range` asks for the rest of a file (a resume). The body is the caller's to read or destroy;
 * `signal` ends the request at any point, the body's reading included. No deadline of its own.
 */
export async function openFileResponse(
  url: string,
  options: Pick<SafeFetchOptions, "maxRedirects" | "userAgent" | "visitor" | "resolve" | "allowAddress">,
  signal: AbortSignal,
  range: RangeHeaders = {},
): Promise<FileResponse> {
  const { hop, url: reached } = await reach(url, options, signal, "identity", range);
  return {
    url: reached,
    status: hop.status,
    contentType: hop.contentType,
    headers: hop.headers,
    body: hop.body,
  };
}

/**
 * GET `url` without reaching the local network: http(s) only, every hop
 * checked, redirects followed by hand, the body decompressed and capped.
 */
export async function safeFetch(url: string, options: SafeFetchOptions = {}): Promise<SafeResponse> {
  const controller = new AbortController();
  let timedOut = false;
  let left = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let since = Date.now();
  const expire = () => {
    timedOut = true;
    controller.abort();
  };
  let timer = setTimeout(expire, left);
  const aside = async <T>(work: () => Promise<T>): Promise<T> => {
    clearTimeout(timer);
    left -= Date.now() - since;
    try {
      return await work();
    } finally {
      since = Date.now();
      timer = setTimeout(expire, Math.max(left, 1));
    }
  };
  const stop = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener("abort", stop);

  try {
    const { hop, url: reached } = await reach(url, options, controller.signal, undefined, undefined, aside);
    const body = await readBody(hop, options.maxBytes ?? DEFAULT_MAX_BYTES, controller.signal);
    return { url: reached.toString(), status: hop.status, contentType: hop.contentType, body };
  } catch (error) {
    if (timedOut) throw new Error("The page took too long to load.");
    if (options.signal?.aborted) throw abortError();
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", stop);
  }
}

export type SafeDownloadOptions = Pick<
  SafeFetchOptions,
  "signal" | "maxRedirects" | "userAgent" | "visitor" | "resolve" | "allowAddress"
> & {
  /** Largest file to write, after decompression. */
  maxBytes: number;
  /** How long the server may take to start answering, redirects included. Default 15 s. */
  timeoutMs?: number;
  /** How long the transfer may stand still before it is given up. Default 30 s. */
  idleMs?: number;
  /**
   * Content types that mean the link isn't the file its name says: a `.pdf`
   * answered with `text/html` is a login or an error page.
   */
  refuse?: string[];
  /** Called with the bytes written so far. */
  onBytes?: (bytes: number) => void;
};

const DEFAULT_IDLE_MS = 30_000;

/**
 * GET `url` into a new file at `filePath`, with `safeFetch`'s guard on every
 * hop. The file is created exclusively (never over one that is there) and
 * written as the bytes arrive, so its size is bounded by `maxBytes`, not by
 * memory. Anything that ends the download early (a stop, a stall, a file that
 * is too large) removes what was written.
 */
export async function safeDownload(
  url: string,
  filePath: string,
  options: SafeDownloadOptions,
): Promise<{ url: string; contentType: string; bytes: number }> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
  };
  arm(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const stop = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  options.signal?.addEventListener("abort", stop);

  let handle: fs.promises.FileHandle | undefined;
  let created = false;
  try {
    // The file's own bytes are asked for: a page is worth compressing on the way, a PDF or an archive isn't.
    const { hop, url: reached } = await reach(url, options, controller.signal, "identity");
    const type = hop.contentType.split(";")[0].trim().toLowerCase();
    if (options.refuse?.includes(type)) {
      // Close it: draining would read an endless or huge body with no cap or deadline.
      hop.body.destroy();
      throw new Error(`This link isn't a file (${type}).`);
    }
    const tooLarge = () => new Error(`The file is larger than ${formatSize(options.maxBytes)}.`);
    // A server that compressed the transfer anyway is unpacked. But `data.tar.gz` sent as
    // "gzip-encoded" (Apache's AddEncoding does that to .gz files) is the file itself: unpacking
    // it would save a tar under a .gz name.
    const encoding = String(hop.headers["content-encoding"] ?? "")
      .trim()
      .toLowerCase();
    const gzipFile = /\.(gz|tgz)$/i.test(filePath) && (encoding === "gzip" || encoding === "x-gzip");
    const unzip = gzipFile ? undefined : decoder(encoding);
    // The size the server announces, when it is the file's own (not a compressed transfer's).
    const announced = Number(hop.headers["content-length"]);
    if (!unzip && Number.isFinite(announced) && announced > options.maxBytes) {
      hop.body.destroy();
      throw tooLarge();
    }
    const stream: Readable = unzip ? hop.body.pipe(unzip) : hop.body;
    if (unzip) hop.body.on("error", (error) => unzip.destroy(error));
    const idleMs = options.idleMs ?? DEFAULT_IDLE_MS;
    let bytes = 0;
    try {
      arm(idleMs);
      handle = await fs.promises.open(filePath, "wx");
      created = true;
      for await (const chunk of stream) {
        if (controller.signal.aborted) throw abortError();
        bytes += (chunk as Buffer).length;
        if (bytes > options.maxBytes) throw tooLarge();
        await handle.write(chunk as Buffer);
        options.onBytes?.(bytes);
        arm(idleMs);
      }
    } finally {
      hop.body.destroy();
      unzip?.destroy();
    }
    await handle.close();
    handle = undefined;
    return { url: reached.toString(), contentType: hop.contentType, bytes };
  } catch (error) {
    await handle?.close().catch(() => undefined);
    if (created) fs.rmSync(filePath, { force: true });
    if (options.signal?.aborted) throw abortError();
    if (timedOut) throw new Error("The download stalled.");
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    options.signal?.removeEventListener("abort", stop);
  }
}
