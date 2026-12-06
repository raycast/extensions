import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import zlib from "node:zlib";
import { buildCp1251Query, buildUtf8Query, decodeResponseBuffer, encodeCp1251Form } from "./encoding";
import { RuTrackerError, createAbortError, isAbortError, raceWithAbort, redactSecrets } from "./errors";
import type {
  CookieEntry,
  HttpRequestOptions,
  HttpResponse,
  PageAuthMeta,
  QueryParamsInput,
  RateLimitBucketName,
  ResolvedSessionConfig,
  SupportedCharset,
} from "./types";
import { API_BASE, API_ORIGIN, absolutizeUrl, getForumBase, isCookieHost, parseProxyUrl } from "./urls";

const PROTECTED_COOKIES = new Set(["bb_session", "cf_clearance"]);
const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504, 520, 521, 522, 524, 525, 526]);
const PRE_DELIVERY_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EADDRNOTAVAIL",
]);
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "ECONNABORTED",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
  "ERR_SOCKET_CLOSED",
  "ECONNREFUSED",
]);
const MAX_REDIRECT_HOPS = 5;
const DEFAULT_TIMEOUT_MS = 18_000;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const MIN_SEARCH_INTERVAL_MS = 400;

interface RateLimitState {
  queue: Promise<void>;
  lastAt: number;
  minIntervalMs: number;
}

const RATE_BUCKETS: Record<RateLimitBucketName, RateLimitState> = {
  api: { queue: Promise.resolve(), lastAt: 0, minIntervalMs: 0 },
  forum: { queue: Promise.resolve(), lastAt: 0, minIntervalMs: 0 },
  search: { queue: Promise.resolve(), lastAt: 0, minIntervalMs: MIN_SEARCH_INTERVAL_MS },
  media: { queue: Promise.resolve(), lastAt: 0, minIntervalMs: 0 },
};

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function headerString(headers: Record<string, string | string[]>, name: string): string {
  const val = headers[name.toLowerCase()];
  if (Array.isArray(val)) return val.join(", ");
  return val ?? "";
}

function decompressBuffer(
  raw: Buffer,
  contentEncoding: string | undefined,
  maxBytes: number | undefined,
  url: string,
  status: number,
): Buffer {
  if (!raw.length || !contentEncoding) return raw;
  const ce = contentEncoding.toLowerCase();
  const zOpts = maxBytes && maxBytes > 0 ? { maxOutputLength: maxBytes } : undefined;
  try {
    if (ce.includes("br")) return zlib.brotliDecompressSync(raw, zOpts);
    if (ce.includes("gzip")) return zlib.gunzipSync(raw, zOpts);
    if (ce.includes("deflate")) {
      try {
        return zlib.inflateSync(raw, zOpts);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code === "ERR_BUFFER_TOO_LARGE") throw err;
        return zlib.inflateRawSync(raw, zOpts);
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ERR_BUFFER_TOO_LARGE") {
      throw new RuTrackerError(`Decompressed response exceeded byte cap (${maxBytes} bytes).`, {
        code: "SIZE_LIMIT",
        url,
        status,
      });
    }
    return raw;
  }
  return raw;
}

export function isCloudflareChallenge(
  status: number,
  headers: Record<string, string | string[]>,
  text: string,
): boolean {
  if (status !== 403 && status !== 503) return false;
  if (headerString(headers, "cf-mitigated").toLowerCase().includes("challenge")) return true;
  return text.includes("_cf_chl_opt") || text.includes("Just a moment...") || text.includes("challenge-platform");
}

function parseSetCookieHeader(raw: string): {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expires?: number;
  deleted: boolean;
} | null {
  const parts = raw.split(";").map((p) => p.trim());
  const first = parts[0];
  if (!first) return null;
  const eq = first.indexOf("=");
  if (eq <= 0) return null;

  const name = first.slice(0, eq).trim();
  const value = first.slice(eq + 1).trim();
  if (!name) return null;

  let domain: string | undefined;
  let cpath: string | undefined;
  let secure: boolean | undefined;
  let httpOnly: boolean | undefined;
  let expires: number | undefined;
  let deleted = !value || value.toLowerCase() === "deleted";

  for (const attr of parts.slice(1)) {
    const aeq = attr.indexOf("=");
    const key = (aeq >= 0 ? attr.slice(0, aeq) : attr).trim().toLowerCase();
    const val = aeq >= 0 ? attr.slice(aeq + 1).trim() : "";
    if (key === "domain" && val) domain = val.toLowerCase();
    else if (key === "path" && val) cpath = val;
    else if (key === "secure") secure = true;
    else if (key === "httponly") httpOnly = true;
    else if (key === "max-age") {
      const sec = Number(val);
      if (Number.isFinite(sec)) {
        if (sec <= 0) deleted = true;
        else expires = Math.floor(Date.now() / 1000 + sec);
      }
    } else if (key === "expires" && val) {
      const ts = Date.parse(val);
      if (Number.isFinite(ts)) {
        const sec = Math.floor(ts / 1000);
        if (sec <= Date.now() / 1000) deleted = true;
        else expires = sec;
      }
    }
  }

  return { name, value, domain, path: cpath, secure, httpOnly, expires, deleted };
}

function cookiePathMatches(reqPath: string, cookiePath: string): boolean {
  const cp = cookiePath || "/";
  if (cp === "/") return true;
  if (reqPath === cp || reqPath.startsWith(cp)) return true;
  if (cp.endsWith("/") && reqPath === cp.slice(0, -1)) return true;
  return false;
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&(?:#(\d+)|#x([0-9a-f]+));/gi, (full, dec, hex) => {
      const cp = dec ? Number(dec) : parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    })
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/**
 * Lightweight zero-DOM extraction of RuTracker auth identity, `form_token`, and PM unread count
 * directly from forum HTML.
 */
export function extractQuickAuthMeta(html: string): PageAuthMeta {
  let loggedIn = false;
  let username: string | undefined;
  let userId: number | undefined;
  let formToken: string | undefined;
  let pmUnread: number | undefined;

  const isGuestMatch = html.match(/IS_GUEST\s*:\s*!!\s*['"]([^'"]*)['"]/);
  if (isGuestMatch) {
    loggedIn = isGuestMatch[1] === "";
  }

  const tokenMatch =
    html.match(/form_token\s*:\s*['"]([a-f0-9]{16,64})['"]/i) ||
    html.match(/name=["']form_token["'][^>]*value=["']([a-f0-9]{16,64})["']/i);
  if (tokenMatch) {
    formToken = tokenMatch[1];
  }

  const userLinkMatch =
    html.match(
      /<a[^>]*id=["']logged-in-username["'][^>]*href=["'][^"']*?(?:[?&]|&amp;)u=(\d+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i,
    ) ||
    html.match(
      /<a[^>]*href=["'][^"']*?profile\.php\?mode=viewprofile(?:&amp;|&)u=(\d+)["'][^>]*id=["']logged-in-username["'][^>]*>([\s\S]*?)<\/a>/i,
    );
  if (userLinkMatch) {
    const uid = Number(userLinkMatch[1]);
    if (Number.isSafeInteger(uid) && uid > 0) userId = uid;
    const uname = decodeBasicEntities(userLinkMatch[2].replace(/<[^>]+>/g, "")).trim();
    if (uname) username = uname;
    loggedIn = true;
  } else {
    const bareUserMatch = html.match(/id=["']logged-in-username["'][^>]*>([\s\S]*?)<\/a>/i);
    if (bareUserMatch) {
      const uname = decodeBasicEntities(bareUserMatch[1].replace(/<[^>]+>/g, "")).trim();
      if (uname) {
        username = uname;
        loggedIn = true;
      }
    }
    const uidMatch = html.match(/profile\.php\?mode=viewprofile(?:&amp;|&)u=(\d+)[^>]*id=["']logged-in-username["']/i);
    if (uidMatch) {
      const uid = Number(uidMatch[1]);
      if (Number.isSafeInteger(uid) && uid > 0) userId = uid;
    }
  }

  const pmMatch = html.match(/<a[^>]*href=["'][^"']*privmsg\.php\?folder=inbox["'][^>]*>([\s\S]*?)<\/a>/i);
  if (pmMatch) {
    const pmText = decodeBasicEntities(pmMatch[1].replace(/<[^>]+>/g, " ")).trim();
    const numMatch = pmText.match(/(\d+)/);
    pmUnread = numMatch ? Number(numMatch[1]) : 0;
  }

  return {
    logged_in: loggedIn,
    ...(username ? { username } : {}),
    ...(userId !== undefined ? { user_id: userId } : {}),
    ...(formToken ? { form_token: formToken } : {}),
    ...(pmUnread !== undefined ? { pm_unread: pmUnread } : {}),
  };
}

function buildProxyAuthHeader(proxy: URL): string | undefined {
  if (!proxy.username && !proxy.password) return undefined;
  const user = decodeURIComponent(proxy.username);
  const pass = decodeURIComponent(proxy.password);
  return `Basic ${Buffer.from(`${user}:${pass}`, "utf8").toString("base64")}`;
}

function isRetryableError(err: unknown): boolean {
  if (isAbortError(err)) return false;
  if (err instanceof RuTrackerError) {
    if (err.code === "TIMEOUT" || err.code === "NETWORK_ERROR") return true;
    return Boolean(err.preDelivery);
  }
  const code = String((err as NodeJS.ErrnoException)?.code || "").toUpperCase();
  return RETRYABLE_NETWORK_CODES.has(code);
}

/**
 * Pure-Node HTTP/1.1 client for RuTracker with direct + HTTP/HTTPS proxy tunneling,
 * WHATWG windows-1251 encoding, byte-capped decompression, redirect validation,
 * write-replay safety, and strict no-bypass Cloudflare detection.
 */
export class RuTrackerHttp {
  private readonly siteOrigin: string;
  private readonly proxy?: URL;
  private readonly userAgent: string;
  private readonly jar = new Map<string, CookieEntry>();
  private formToken = "";
  private inFlightFormToken?: Promise<string>;
  private username?: string;
  private userId?: number;

  constructor(config: ResolvedSessionConfig) {
    this.siteOrigin = config.siteOrigin;
    this.proxy = config.proxyUrl ? parseProxyUrl(config.proxyUrl)?.url : undefined;
    this.userAgent = config.userAgent;
    for (const c of config.cookies) {
      if (c.name && c.value) {
        this.jar.set(c.name, { ...c });
      }
    }
  }

  getSiteOrigin(): string {
    return this.siteOrigin;
  }

  getForumBase(): string {
    return getForumBase(this.siteOrigin);
  }

  getUserAgent(): string {
    return this.userAgent;
  }

  hasAuthCookies(): boolean {
    const bb = this.jar.get("bb_session");
    return Boolean(bb?.value?.trim());
  }

  getFormToken(): string {
    return this.formToken;
  }

  getDetectedIdentity(): { username?: string; userId?: number } {
    return {
      ...(this.username ? { username: this.username } : {}),
      ...(this.userId ? { userId: this.userId } : {}),
    };
  }

  /**
   * Obtains RuTracker's CSRF `form_token`.
   * StrictMode-safe: deduplicated shared work runs on its own timeout without caller's AbortSignal,
   * and each caller waits via `raceWithAbort`.
   */
  async ensureFormToken(hintUrl?: string, signal?: AbortSignal): Promise<string> {
    if (this.formToken) return this.formToken;
    if (!this.inFlightFormToken) {
      const target = hintUrl ?? `${this.getForumBase()}/index.php`;
      const shared = (async () => {
        const res = await this.getHtml(target, { bucket: "forum", timeoutMs: DEFAULT_TIMEOUT_MS });
        const meta = extractQuickAuthMeta(res.text);
        if (meta.form_token) this.formToken = meta.form_token;
        if (meta.username) this.username = meta.username;
        if (meta.user_id) this.userId = meta.user_id;
        if (!this.formToken) {
          throw new RuTrackerError("Could not obtain a RuTracker CSRF form token.", {
            code: meta.logged_in ? "CSRF_MISSING" : "AUTH_REQUIRED",
            url: res.finalUrl,
            hint: "Sign in to RuTracker in your browser and update your session cookies in Cookie Manager or Extension Preferences.",
          });
        }
        return this.formToken;
      })();
      shared.catch(() => {});
      const wrapped = shared.finally(() => {
        if (this.inFlightFormToken === wrapped) {
          this.inFlightFormToken = undefined;
        }
      });
      wrapped.catch(() => {});
      this.inFlightFormToken = wrapped;
    }
    return raceWithAbort(this.inFlightFormToken, signal);
  }

  getCookieHeader(hostname: string, reqPath = "/"): string {
    if (!isCookieHost(hostname, this.siteOrigin)) return "";
    const nowSec = Math.floor(Date.now() / 1000);
    const pairs: string[] = [];
    for (const c of this.jar.values()) {
      if (!c.value) continue;
      if (c.expires && c.expires < nowSec) continue;
      if (!cookiePathMatches(reqPath, c.path || "/")) continue;
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join("; ");
  }

  private absorbSetCookies(headers: Record<string, string | string[]>, hostname: string, urlStr: string): void {
    if (!isCookieHost(hostname, this.siteOrigin)) return;
    const rawList = headers["set-cookie"];
    if (!rawList) return;
    const list = Array.isArray(rawList) ? rawList : [rawList];
    const isLogout = /login\.php.*logout=1/i.test(urlStr);

    for (const raw of list) {
      const parsed = parseSetCookieHeader(raw);
      if (!parsed) continue;
      const prev = this.jar.get(parsed.name);

      if (parsed.deleted) {
        if (PROTECTED_COOKIES.has(parsed.name) && !isLogout) {
          continue;
        }
        this.jar.delete(parsed.name);
        continue;
      }

      this.jar.set(parsed.name, {
        name: parsed.name,
        value: parsed.value,
        domain: parsed.domain || prev?.domain || `.${new URL(this.siteOrigin).hostname.toLowerCase()}`,
        path: parsed.path || prev?.path || (parsed.name.startsWith("bb_") ? "/forum/" : "/"),
        ...(parsed.secure !== undefined
          ? { secure: parsed.secure }
          : prev?.secure !== undefined
            ? { secure: prev.secure }
            : {}),
        ...(parsed.httpOnly !== undefined
          ? { httpOnly: parsed.httpOnly }
          : prev?.httpOnly !== undefined
            ? { httpOnly: prev.httpOnly }
            : {}),
        ...(parsed.expires !== undefined
          ? { expires: parsed.expires }
          : prev?.expires !== undefined
            ? { expires: prev.expires }
            : {}),
      });
    }
  }

  private inferBucket(urlStr: string, explicit?: RateLimitBucketName): RateLimitBucketName {
    if (explicit) return explicit;
    try {
      const u = new URL(urlStr);
      const h = u.hostname.toLowerCase();
      if (h === "api.rutracker.cc") return "api";
      if (/\/(?:tracker|search)\.php$/i.test(u.pathname)) return "search";
      if (/\/dl\.php$/i.test(u.pathname) || !isCookieHost(h, this.siteOrigin)) return "media";
      return "forum";
    } catch {
      return "forum";
    }
  }

  private async waitBucketSlot(bucketName: RateLimitBucketName, signal?: AbortSignal): Promise<void> {
    const state = RATE_BUCKETS[bucketName];
    if (state.minIntervalMs <= 0) return;
    if (signal?.aborted) throw createAbortError(signal);

    const prev = state.queue;
    let release!: () => void;
    state.queue = new Promise<void>((res) => {
      release = res;
    });
    try {
      await raceWithAbort(prev, signal);
      const waitMs = state.minIntervalMs - (Date.now() - state.lastAt);
      if (waitMs > 0) {
        await sleepAbortable(waitMs, signal);
      }
      state.lastAt = Date.now();
    } finally {
      release();
    }
  }

  private buildUrlWithQuery(
    urlOrPath: string,
    query?: QueryParamsInput,
    queryEncoding: "cp1251" | "utf8" = "cp1251",
    keepBrackets = false,
  ): string {
    const abs = absolutizeUrl(urlOrPath, this.siteOrigin, `${this.getForumBase()}/`);
    if (!query) return abs;
    const qs =
      queryEncoding === "utf8" ? buildUtf8Query(query) : buildCp1251Query(query, { formPlus: true, keepBrackets });
    if (!qs) return abs;
    const hashIdx = abs.indexOf("#");
    const base = hashIdx >= 0 ? abs.slice(0, hashIdx) : abs;
    const hash = hashIdx >= 0 ? abs.slice(hashIdx) : "";
    const sep = base.includes("?") ? (base.endsWith("?") || base.endsWith("&") ? "" : "&") : "?";
    return `${base}${sep}${qs}${hash}`;
  }

  private openProxyConnectTunnel(
    proxy: URL,
    targetHost: string,
    targetPort: number,
    remainingMs: number,
    signal?: AbortSignal,
  ): Promise<import("node:net").Socket> {
    if (signal?.aborted) return Promise.reject(createAbortError(signal));

    const proxyTransport = proxy.protocol === "https:" ? https : http;
    const proxyPort = proxy.port ? Number(proxy.port) : proxy.protocol === "https:" ? 443 : 80;
    const authority = `${targetHost}:${targetPort}`;
    const headers: Record<string, string> = {
      Host: authority,
      "User-Agent": this.userAgent,
      "Proxy-Connection": "Keep-Alive",
    };
    const proxyAuth = buildProxyAuthHeader(proxy);
    if (proxyAuth) {
      headers["Proxy-Authorization"] = proxyAuth;
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let socketConnected = false;

      const finishErr = (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(err);
      };

      const connectReq = proxyTransport.request({
        protocol: proxy.protocol,
        hostname: proxy.hostname,
        port: proxyPort,
        method: "CONNECT",
        path: authority,
        headers,
        agent: false,
      });

      const onAbort = () => {
        connectReq.destroy();
        finishErr(createAbortError(signal));
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      connectReq.on("socket", (socket) => {
        socket.unref();
        socket.once("connect", () => {
          socketConnected = true;
        });
      });

      connectReq.on("connect", (res, socket, head) => {
        if (settled) {
          socket.destroy();
          return;
        }
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);

        if (res.statusCode !== 200) {
          socket.destroy();
          const detail =
            res.statusCode === 407
              ? "Proxy requires authentication (HTTP 407)."
              : `Proxy CONNECT tunnel failed with HTTP ${res.statusCode ?? 0}.`;
          reject(
            new RuTrackerError(detail, {
              code: "PROXY_ERROR",
              status: res.statusCode,
              hint: "Check your HTTP/HTTPS Proxy URL and credentials in Extension Preferences.",
            }),
          );
          return;
        }

        if (head && head.length > 0) {
          socket.unshift(head);
        }
        resolve(socket);
      });

      connectReq.on("error", (err) => {
        const code = String((err as NodeJS.ErrnoException).code || "").toUpperCase();
        finishErr(
          new RuTrackerError(`Could not connect to proxy (${code || err.message}).`, {
            code: "PROXY_ERROR",
            preDelivery: !socketConnected && PRE_DELIVERY_CODES.has(code),
            hint: "Verify that your HTTP/HTTPS proxy is running and reachable.",
          }),
        );
      });

      const timer = setTimeout(() => {
        connectReq.destroy();
        finishErr(
          new RuTrackerError(`Proxy tunnel timed out after ${remainingMs}ms.`, {
            code: "TIMEOUT",
            hint: "Check your HTTP/HTTPS Proxy URL or network connection.",
          }),
        );
      }, remainingMs);

      connectReq.end();
    });
  }

  private async singleHttpAttempt(
    urlStr: string,
    method: "GET" | "POST",
    bodyBuf: Buffer | null,
    extraHeaders: Record<string, string>,
    opts: {
      sendCookies: boolean;
      timeoutMs: number;
      maxBytes: number;
      bucket: RateLimitBucketName;
      signal?: AbortSignal;
    },
  ): Promise<{ status: number; headers: Record<string, string | string[]>; rawBuf: Buffer }> {
    if (opts.signal?.aborted) throw createAbortError(opts.signal);

    const startedAt = Date.now();
    const u = new URL(urlStr);
    const reqHeaders: Record<string, string> = {
      "User-Agent": this.userAgent,
      Accept:
        opts.bucket === "api"
          ? "application/json, text/plain, */*"
          : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
      "Accept-Encoding": "gzip, deflate, br",
      Connection: "close",
    };

    for (const [k, v] of Object.entries(extraHeaders)) {
      const lk = k.toLowerCase();
      if (lk === "cookie" || lk === "host" || lk === "connection" || lk === "content-length") continue;
      for (const existing of Object.keys(reqHeaders)) {
        if (existing.toLowerCase() === lk) delete reqHeaders[existing];
      }
      reqHeaders[k] = v;
    }

    if (opts.sendCookies && isCookieHost(u.hostname, this.siteOrigin)) {
      const ck = this.getCookieHeader(u.hostname, u.pathname);
      if (ck) reqHeaders.Cookie = ck;
    }

    if (bodyBuf !== null) {
      reqHeaders["Content-Length"] = String(bodyBuf.byteLength);
    }

    let tunnelSocket: import("node:net").Socket | undefined;
    if (this.proxy && u.protocol === "https:") {
      const targetPort = u.port ? Number(u.port) : 443;
      tunnelSocket = await this.openProxyConnectTunnel(
        this.proxy,
        u.hostname,
        targetPort,
        Math.max(1000, opts.timeoutMs),
        opts.signal,
      );
    }

    const remainingMs = Math.max(1000, opts.timeoutMs - (Date.now() - startedAt));
    if (opts.signal?.aborted) {
      tunnelSocket?.destroy();
      throw createAbortError(opts.signal);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let socketConnected = Boolean(tunnelSocket);

      const finishErr = (err: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
        tunnelSocket?.destroy();
        reject(err);
      };

      let req: http.ClientRequest;
      const handleResponse = (res: http.IncomingMessage) => {
        const status = res.statusCode ?? 0;
        const respHeaders: Record<string, string | string[]> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (v !== undefined) respHeaders[k.toLowerCase()] = v;
        }

        const cl = Number(headerString(respHeaders, "content-length"));
        if (opts.maxBytes > 0 && Number.isFinite(cl) && cl > opts.maxBytes) {
          req.destroy();
          res.resume();
          finishErr(
            new RuTrackerError(`Response exceeds byte cap (${cl} > ${opts.maxBytes} bytes).`, {
              code: "SIZE_LIMIT",
              url: urlStr,
              status,
            }),
          );
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on("data", (chunk: Buffer) => {
          if (settled) return;
          totalBytes += chunk.byteLength;
          if (opts.maxBytes > 0 && totalBytes > opts.maxBytes) {
            req.destroy();
            res.destroy();
            finishErr(
              new RuTrackerError(`Response stream exceeded byte cap (${opts.maxBytes} bytes).`, {
                code: "SIZE_LIMIT",
                url: urlStr,
                status,
              }),
            );
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          opts.signal?.removeEventListener("abort", onAbort);
          resolve({ status, headers: respHeaders, rawBuf: Buffer.concat(chunks) });
        });

        res.on("close", () => {
          if (!settled && !res.complete) {
            finishErr(
              new RuTrackerError("Connection closed before the response completed.", {
                code: "NETWORK_ERROR",
                url: urlStr,
                status,
              }),
            );
          }
        });

        res.on("error", (err) => {
          finishErr(
            new RuTrackerError(`Response stream error: ${err.message}`, {
              code: "NETWORK_ERROR",
              url: urlStr,
              status,
            }),
          );
        });
      };

      if (tunnelSocket) {
        const activeTunnel = tunnelSocket;
        req = https.request(
          {
            protocol: "https:",
            hostname: u.hostname,
            port: u.port ? Number(u.port) : 443,
            path: u.pathname + u.search,
            method,
            headers: {
              ...reqHeaders,
              Host: u.host,
            },
            agent: false,
            createConnection: () =>
              tls.connect({
                socket: activeTunnel,
                servername: u.hostname,
              }),
          },
          handleResponse,
        );
      } else if (this.proxy && u.protocol === "http:") {
        const proxyTransport = this.proxy.protocol === "https:" ? https : http;
        const proxyAuth = buildProxyAuthHeader(this.proxy);
        req = proxyTransport.request(
          {
            protocol: this.proxy.protocol,
            hostname: this.proxy.hostname,
            port: this.proxy.port ? Number(this.proxy.port) : this.proxy.protocol === "https:" ? 443 : 80,
            path: u.toString(),
            method,
            headers: {
              ...reqHeaders,
              Host: u.host,
              ...(proxyAuth ? { "Proxy-Authorization": proxyAuth } : {}),
            },
            agent: false,
          },
          handleResponse,
        );
      } else {
        const transport = u.protocol === "http:" ? http : https;
        req = transport.request(
          {
            protocol: u.protocol,
            hostname: u.hostname,
            port: u.port ? Number(u.port) : undefined,
            path: u.pathname + u.search,
            method,
            headers: reqHeaders,
            agent: false,
            family: 4,
          },
          handleResponse,
        );
      }

      const onAbort = () => {
        req.destroy();
        finishErr(createAbortError(opts.signal));
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });

      req.on("socket", (socket) => {
        socket.unref();
        socket.once("connect", () => {
          socketConnected = true;
        });
      });

      const timer = setTimeout(() => {
        req.destroy();
        finishErr(
          new RuTrackerError(`Request timed out after ${opts.timeoutMs}ms.`, {
            code: "TIMEOUT",
            url: urlStr,
            hint: "Check your internet connection, VPN, or HTTP/HTTPS Proxy URL in Extension Preferences.",
          }),
        );
      }, remainingMs);

      req.on("error", (err) => {
        const code = String((err as NodeJS.ErrnoException).code || "").toUpperCase();
        const isPreDelivery = !socketConnected && PRE_DELIVERY_CODES.has(code);
        finishErr(
          new RuTrackerError(`Network error (${code || redactSecrets(err.message)}).`, {
            code: "NETWORK_ERROR",
            url: urlStr,
            preDelivery: isPreDelivery,
            hint: "Check network connectivity, VPN routing, or configure an HTTP/HTTPS Proxy URL in Extension Preferences.",
          }),
        );
      });

      if (bodyBuf !== null) {
        req.write(bodyBuf);
      }
      req.end();
    });
  }

  async request(urlOrPath: string, opts?: HttpRequestOptions): Promise<HttpResponse> {
    if (opts?.signal?.aborted) throw createAbortError(opts.signal);

    const startAbs = absolutizeUrl(urlOrPath, this.siteOrigin, `${this.getForumBase()}/`);
    const startHost = new URL(startAbs).hostname.toLowerCase();
    const defaultEncoding: "cp1251" | "utf8" = startHost === "api.rutracker.cc" ? "utf8" : "cp1251";
    const startUrl = this.buildUrlWithQuery(
      urlOrPath,
      opts?.query,
      opts?.queryEncoding ?? defaultEncoding,
      opts?.keepBrackets ?? false,
    );

    const bucket = this.inferBucket(startUrl, opts?.bucket);
    await this.waitBucketSlot(bucket, opts?.signal);

    let currentUrl = startUrl;
    let currentMethod: "GET" | "POST" = opts?.method ?? "GET";
    const extraHeaders: Record<string, string> = { ...(opts?.headers || {}) };

    let bodyBuf: Buffer | null = null;
    if (opts?.form) {
      const formEnc = opts.formEncoding ?? defaultEncoding;
      const encoded =
        formEnc === "utf8"
          ? buildUtf8Query(opts.form)
          : encodeCp1251Form(opts.form, { keepBrackets: opts.keepBrackets });
      bodyBuf = Buffer.from(encoded, "ascii");
      if (!Object.keys(extraHeaders).some((k) => k.toLowerCase() === "content-type")) {
        extraHeaders["Content-Type"] =
          formEnc === "utf8" ? "application/x-www-form-urlencoded; charset=UTF-8" : "application/x-www-form-urlencoded";
      }
    } else if (opts?.body !== undefined) {
      bodyBuf = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body, "utf8");
    }

    if (currentMethod === "POST" && !Object.keys(extraHeaders).some((k) => k.toLowerCase() === "origin")) {
      const u = new URL(currentUrl);
      if (isCookieHost(u.hostname, this.siteOrigin)) {
        extraHeaders.Origin = u.origin;
      }
    }

    const followRedirects = opts?.followRedirects ?? true;
    const isSafeToRetry = currentMethod === "GET" || opts?.idempotent === true;
    const maxRetries = opts?.retries ?? (isSafeToRetry ? 3 : 2);
    const totalTimeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const deadlineAt = Date.now() + totalTimeoutMs;
    const maxBytes = opts?.maxBytes ?? DEFAULT_MAX_BYTES;
    const baseSendCookies = opts?.sendCookies ?? isCookieHost(startHost, this.siteOrigin);
    const visitedUrls = new Set<string>([currentUrl]);

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      let attemptRes: {
        status: number;
        headers: Record<string, string | string[]>;
        rawBuf: Buffer;
      } | null = null;
      let lastErr: unknown;

      for (let attempt = 0; attempt < maxRetries; attempt++) {
        const remainingMs = deadlineAt - Date.now();
        if (remainingMs <= 0) {
          throw new RuTrackerError(`Request timed out after ${totalTimeoutMs}ms.`, {
            code: "TIMEOUT",
            url: currentUrl,
          });
        }

        const curHost = new URL(currentUrl).hostname.toLowerCase();
        const sendCookies = baseSendCookies && isCookieHost(curHost, this.siteOrigin);

        try {
          const r = await this.singleHttpAttempt(currentUrl, currentMethod, bodyBuf, extraHeaders, {
            sendCookies,
            timeoutMs: remainingMs,
            maxBytes,
            bucket,
            signal: opts?.signal,
          });

          if (RETRYABLE_STATUS_CODES.has(r.status) && isSafeToRetry && attempt < maxRetries - 1) {
            await sleepAbortable(Math.min(700 * 2 ** attempt, Math.max(250, deadlineAt - Date.now())), opts?.signal);
            continue;
          }
          attemptRes = r;
          break;
        } catch (err) {
          lastErr = err;
          if (isAbortError(err)) throw err;
          if (
            err instanceof RuTrackerError &&
            (err.code === "SIZE_LIMIT" || err.code === "PROXY_ERROR" || err.code === "CLOUDFLARE_CHALLENGE")
          ) {
            throw err;
          }
          // Write-replay safety: never replay mutating POST requests after socket connection!
          const preDeliveryOnly = err instanceof RuTrackerError && err.preDelivery === true;
          const canRetry = (isSafeToRetry && isRetryableError(err)) || preDeliveryOnly;
          if (canRetry && attempt < maxRetries - 1) {
            await sleepAbortable(Math.min(500 * 2 ** attempt, Math.max(200, deadlineAt - Date.now())), opts?.signal);
            continue;
          }
          throw err;
        }
      }

      if (!attemptRes) {
        throw lastErr instanceof Error
          ? lastErr
          : new RuTrackerError(`Request failed: ${currentUrl}`, { code: "NETWORK_ERROR", url: currentUrl });
      }

      const curUrlObj = new URL(currentUrl);
      this.absorbSetCookies(attemptRes.headers, curUrlObj.hostname, currentUrl);

      const location = headerString(attemptRes.headers, "location").trim() || undefined;
      if (
        followRedirects &&
        location &&
        [301, 302, 303, 307, 308].includes(attemptRes.status) &&
        hop < MAX_REDIRECT_HOPS
      ) {
        let nextUrlObj: URL;
        try {
          nextUrlObj = new URL(location, currentUrl);
        } catch {
          throw new RuTrackerError("Server returned a malformed redirect Location header.", {
            code: "INVALID_URL",
            url: currentUrl,
          });
        }

        if (nextUrlObj.protocol !== "https:" && nextUrlObj.protocol !== "http:") {
          throw new RuTrackerError(`Blocked redirect to unsupported protocol "${nextUrlObj.protocol}".`, {
            code: "INVALID_URL",
            url: currentUrl,
          });
        }
        if (curUrlObj.protocol === "https:" && nextUrlObj.protocol === "http:") {
          // Upgrade known RuTracker origins instead of downgrading HTTPS -> HTTP; block arbitrary downgrades
          if (isCookieHost(nextUrlObj.hostname, this.siteOrigin)) {
            nextUrlObj.protocol = "https:";
          } else {
            throw new RuTrackerError("Blocked insecure HTTPS-to-HTTP redirect.", {
              code: "INVALID_URL",
              url: currentUrl,
            });
          }
        }

        const nextUrl = nextUrlObj.toString();
        if (visitedUrls.has(nextUrl)) {
          throw new RuTrackerError("Detected a redirect loop.", {
            code: "TOO_MANY_REDIRECTS",
            url: nextUrl,
          });
        }
        visitedUrls.add(nextUrl);

        if (nextUrlObj.origin !== curUrlObj.origin) {
          for (const key of Object.keys(extraHeaders)) {
            const lk = key.toLowerCase();
            if (lk === "authorization" || lk === "referer" || lk === "origin" || lk === "cookie") {
              delete extraHeaders[key];
            }
          }
        }
        if (attemptRes.status === 301 || attemptRes.status === 302 || attemptRes.status === 303) {
          currentMethod = "GET";
          bodyBuf = null;
          for (const key of Object.keys(extraHeaders)) {
            const lk = key.toLowerCase();
            if (lk === "content-type" || lk === "origin") {
              delete extraHeaders[key];
            }
          }
        }
        currentUrl = nextUrl;
        continue;
      }

      const contentEncoding = headerString(attemptRes.headers, "content-encoding");
      const contentType = headerString(attemptRes.headers, "content-type");
      const buffer = decompressBuffer(attemptRes.rawBuf, contentEncoding, maxBytes, currentUrl, attemptRes.status);
      if (maxBytes > 0 && buffer.byteLength > maxBytes) {
        throw new RuTrackerError(
          `Decompressed response exceeded byte cap (${buffer.byteLength} > ${maxBytes} bytes).`,
          {
            code: "SIZE_LIMIT",
            url: currentUrl,
            status: attemptRes.status,
          },
        );
      }

      const fallbackCharset: SupportedCharset =
        opts?.defaultCharset ?? (curUrlObj.hostname.toLowerCase() === "api.rutracker.cc" ? "utf-8" : "windows-1251");
      let text = "";
      let charset: SupportedCharset = fallbackCharset;
      if (!opts?.binary) {
        if (opts?.decodeCharset && opts.decodeCharset !== "auto") {
          charset = opts.decodeCharset;
          text = new TextDecoder(charset).decode(buffer);
        } else {
          const decoded = decodeResponseBuffer(buffer, contentType, fallbackCharset);
          text = decoded.text;
          charset = decoded.charset;
        }
      }

      // Strict No-Bypass Policy: never automate Cloudflare/CAPTCHA checks; instruct user cleanly.
      const cfText =
        opts?.binary &&
        (attemptRes.status === 403 || attemptRes.status === 503) &&
        contentType.toLowerCase().includes("text/html")
          ? buffer.subarray(0, 16_384).toString("latin1")
          : text;
      if ((opts?.throwOnCloudflare ?? true) && isCloudflareChallenge(attemptRes.status, attemptRes.headers, cfText)) {
        throw new RuTrackerError(`Cloudflare verification blocked the request (HTTP ${attemptRes.status}).`, {
          status: attemptRes.status,
          code: "CLOUDFLARE_CHALLENGE",
          url: currentUrl,
          hint: `Open ${this.getForumBase()}/ in any desktop browser, complete the check manually, then update your cf_clearance cookie and matching Browser User-Agent in Cookie Manager or Extension Preferences.`,
        });
      }

      if (
        !opts?.binary &&
        isCookieHost(curUrlObj.hostname, this.siteOrigin) &&
        attemptRes.status >= 200 &&
        attemptRes.status < 300 &&
        contentType.toLowerCase().includes("text/html")
      ) {
        const meta = extractQuickAuthMeta(text);
        if (meta.form_token) this.formToken = meta.form_token;
        if (meta.username) this.username = meta.username;
        if (meta.user_id) this.userId = meta.user_id;
      }

      return {
        status: attemptRes.status,
        url: startUrl,
        finalUrl: currentUrl,
        headers: attemptRes.headers,
        ...(location ? { location } : {}),
        buffer,
        text,
        charset,
      };
    }

    throw new RuTrackerError(`Exceeded maximum redirect hops (${MAX_REDIRECT_HOPS}).`, {
      code: "TOO_MANY_REDIRECTS",
      url: currentUrl,
    });
  }

  async getHtml(urlOrPath: string, opts?: Omit<HttpRequestOptions, "method">): Promise<HttpResponse> {
    const res = await this.request(urlOrPath, { ...opts, method: "GET" });
    if (res.status < 200 || res.status >= 400) {
      throw new RuTrackerError(`HTTP ${res.status} fetching RuTracker page.`, {
        status: res.status,
        code: res.status === 404 ? "NOT_FOUND" : "HTTP_ERROR",
        url: res.finalUrl,
        hint:
          res.status === 403
            ? "Your session cookies or Browser User-Agent may have expired. Refresh cookies from your browser and update Cookie Manager or Extension Preferences."
            : undefined,
      });
    }
    return res;
  }

  async postForm(
    urlOrPath: string,
    form: QueryParamsInput,
    opts?: Omit<HttpRequestOptions, "method" | "form">,
  ): Promise<HttpResponse> {
    return this.request(urlOrPath, { ...opts, method: "POST", form });
  }

  async getApiJson<T = unknown>(
    endpoint: string,
    query?: QueryParamsInput,
    opts?: { timeoutMs?: number; signal?: AbortSignal },
  ): Promise<T> {
    const cleanEp = endpoint.replace(/^\/+/, "");
    const targetUrl =
      cleanEp.startsWith("http://") || cleanEp.startsWith("https://") ? cleanEp : `${API_BASE}/${cleanEp}`;

    const u = new URL(targetUrl);
    if (u.origin !== API_ORIGIN) {
      throw new RuTrackerError(`Refusing API request to unexpected origin: ${u.origin}`, {
        code: "INVALID_URL",
        url: targetUrl,
      });
    }

    const res = await this.request(targetUrl, {
      method: "GET",
      query,
      queryEncoding: "utf8",
      decodeCharset: "utf-8",
      defaultCharset: "utf-8",
      sendCookies: false,
      bucket: "api",
      timeoutMs: opts?.timeoutMs ?? 20_000,
      retries: 3,
      signal: opts?.signal,
      throwOnCloudflare: false,
    });

    if (res.status === 404) {
      throw new RuTrackerError(`Public API endpoint returned HTTP 404 (${cleanEp}).`, {
        status: 404,
        code: "NOT_FOUND",
        url: res.finalUrl,
      });
    }
    if (res.status < 200 || res.status >= 300) {
      throw new RuTrackerError(`api.rutracker.cc returned HTTP ${res.status}.`, {
        status: res.status,
        code: "API_ERROR",
        url: res.finalUrl,
      });
    }

    try {
      return JSON.parse(res.text) as T;
    } catch {
      throw new RuTrackerError("api.rutracker.cc returned invalid JSON.", {
        status: res.status,
        code: "API_ERROR",
        url: res.finalUrl,
      });
    }
  }
}
