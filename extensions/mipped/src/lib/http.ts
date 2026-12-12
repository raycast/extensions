import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import zlib from "node:zlib";
import {
  CORE_AUTH_COOKIE_NAMES,
  dedupeCookies,
  getDefaultUserAgent,
  hasCoreAuthCookies,
  saveRotatedCookieOverlay,
} from "./cookies";
import { MippedError, createAbortError, isAbortError } from "./errors";
import type { CookieEntry, ResolvedSessionConfig } from "./types";
import { FORUM_BASE, absolutizeUrl, isMippedCookieHost, parseProxyUrl } from "./urls";

const MAX_REDIRECT_HOPS = 6;
const DEFAULT_TIMEOUT_MS = 22_000;
const DEFAULT_MAX_BYTES = 12 * 1024 * 1024;
const PRE_DELIVERY_ERR_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EADDRNOTAVAIL",
]);

export interface HttpRequestOptions {
  method?: "GET" | "POST";
  params?: Record<string, string | number | boolean | undefined>;
  body?: Buffer | string | URLSearchParams;
  headers?: Record<string, string>;
  followRedirects?: boolean;
  timeoutMs?: number;
  retries?: number;
  /**
   * Must be `false` for all non-idempotent writes (reply, react, create thread,
   * poll vote, watch, bookmark, DM reply/start/leave, mark alerts read).
   * When `false`, requests NEVER auto-retry on timeouts, resets, or error responses.
   */
  idempotent?: boolean;
  sendCookies?: boolean;
  maxBytes?: number;
  throwOnCloudflare?: boolean;
  signal?: AbortSignal;
}

export interface HttpResponse {
  status: number;
  url: string;
  finalUrl: string;
  headers: Record<string, string | string[]>;
  location?: string;
  buffer: Buffer;
  text: string;
}

function headerString(headers: Record<string, string | string[]>, name: string): string {
  const val = headers[name.toLowerCase()];
  if (Array.isArray(val)) return val.join(", ");
  return val ?? "";
}

function decompressBuffer(
  raw: Buffer,
  contentEncoding: string | undefined,
  maxBytes: number,
  url: string,
  status: number,
): Buffer {
  if (!raw.length || !contentEncoding) return raw;
  const ce = contentEncoding.toLowerCase();
  const zOpts = maxBytes > 0 ? { maxOutputLength: maxBytes } : undefined;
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
      throw new MippedError(`Decompressed response exceeded byte cap (${maxBytes} bytes).`, {
        code: "SIZE_LIMIT",
        url,
        status,
      });
    }
    return raw;
  }
  return raw;
}

export function isCloudflareChallengeResponse(
  status: number,
  headers: Record<string, string | string[]>,
  text: string,
): boolean {
  if (status !== 403 && status !== 503 && status !== 429) return false;
  if (headerString(headers, "cf-mitigated").toLowerCase().includes("challenge")) return true;
  return (
    text.includes("_cf_chl_opt") ||
    text.includes("Just a moment...") ||
    text.includes("challenges.cloudflare.com") ||
    text.includes("Attention Required! | Cloudflare") ||
    text.includes("cf-turnstile")
  );
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parseSetCookieExpires(attrs: string[]): number | undefined {
  for (const attr of attrs) {
    const trimmed = attr.trim();
    const maxAgeMatch = trimmed.match(/^max-age\s*=\s*(-?\d+)$/i);
    if (maxAgeMatch) {
      const sec = Number(maxAgeMatch[1]);
      if (sec <= 0) return 0;
      return Math.floor(Date.now() / 1000) + sec;
    }
    const expMatch = trimmed.match(/^expires\s*=\s*(.+)$/i);
    if (expMatch) {
      const ts = Date.parse(expMatch[1].trim());
      if (!Number.isNaN(ts)) return Math.floor(ts / 1000);
    }
  }
  return undefined;
}

export class MippedHttp {
  private jar = new Map<string, CookieEntry>();
  private rotatedOverlay = new Map<string, CookieEntry>();
  private sessionFingerprint = "";
  private sourceFp = "none";
  private sessionGeneration = 0;
  private userAgent = getDefaultUserAgent();
  private proxyUrl: URL | null = null;
  private proxyUrlRaw = "";

  syncSession(resolved: ResolvedSessionConfig): boolean {
    const nextUa = resolved.userAgent || getDefaultUserAgent();
    const nextProxyRaw = resolved.proxyUrl || "";
    const changed =
      resolved.fingerprint !== this.sessionFingerprint ||
      nextUa !== this.userAgent ||
      nextProxyRaw !== this.proxyUrlRaw;

    this.userAgent = nextUa;
    this.proxyUrlRaw = nextProxyRaw;
    this.proxyUrl = nextProxyRaw ? (parseProxyUrl(nextProxyRaw)?.url ?? null) : null;

    if (!changed) {
      return false;
    }

    this.sessionGeneration += 1;
    this.sessionFingerprint = resolved.fingerprint;
    this.sourceFp = resolved.sourceFp;
    this.jar.clear();
    this.rotatedOverlay.clear();
    for (const c of dedupeCookies(resolved.cookies)) {
      this.jar.set(c.name, c);
    }
    for (const c of dedupeCookies(resolved.rotatedOverlayCookies)) {
      this.rotatedOverlay.set(c.name, c);
    }
    return true;
  }

  getUserAgent(): string {
    return this.userAgent;
  }

  getCookies(): CookieEntry[] {
    return Array.from(this.jar.values());
  }

  hasAuthCookies(): boolean {
    return hasCoreAuthCookies(Array.from(this.jar.values()));
  }

  getCookieHeader(hostname: string, reqPath = "/"): string {
    if (!isMippedCookieHost(hostname)) return "";
    const nowSec = Math.floor(Date.now() / 1000);
    const pairs: string[] = [];
    for (const c of this.jar.values()) {
      if (!c.value) continue;
      if (c.expires && c.expires <= nowSec) continue;
      const cPath = c.path || "/";
      if (!reqPath.startsWith(cPath)) continue;
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join("; ");
  }

  private absorbSetCookies(
    headers: Record<string, string | string[]>,
    hostname: string,
    urlStr: string,
    requestGeneration?: number,
  ): void {
    if (requestGeneration !== undefined && requestGeneration !== this.sessionGeneration) return;
    if (!isMippedCookieHost(hostname)) return;
    const rawList = headers["set-cookie"];
    if (!rawList) return;
    const list = Array.isArray(rawList) ? rawList : [rawList];
    const isLogout = /\/logout/i.test(urlStr);
    const nowSec = Math.floor(Date.now() / 1000);
    let mutated = false;

    for (const raw of list) {
      const parts = raw.split(";");
      const pair = parts[0] || "";
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!name || /[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) continue;

      const attrs = parts.slice(1);
      const expires = parseSetCookieExpires(attrs);
      const isDeleting = !value || value === "deleted" || (expires !== undefined && expires <= nowSec);

      if (isDeleting) {
        if (CORE_AUTH_COOKIE_NAMES.has(name) && !isLogout) {
          continue;
        }
        if (this.jar.has(name)) {
          this.jar.delete(name);
          this.rotatedOverlay.delete(name);
          mutated = true;
        }
        continue;
      }

      const prev = this.jar.get(name);
      const nextEntry: CookieEntry = {
        name,
        value,
        domain: ".mipped.com",
        path: "/",
        secure: true,
        ...(expires !== undefined ? { expires } : {}),
      };
      if (!prev || prev.value !== value) {
        this.jar.set(name, nextEntry);
        this.rotatedOverlay.set(name, nextEntry);
        mutated = true;
      }
    }

    if (mutated && this.sourceFp && this.sourceFp !== "none") {
      const overlayFp = this.sourceFp;
      const overlaySnapshot = Array.from(this.rotatedOverlay.values());
      // Persist rotated cookies asynchronously into encrypted LocalStorage overlay keyed by sourceFp.
      void saveRotatedCookieOverlay(overlayFp, overlaySnapshot).catch(() => {
        // Ignore overlay write errors so live network calls stay resilient.
      });
    }
  }

  private buildHeaders(
    u: URL,
    extraHeaders: Record<string, string>,
    bodyBuf: Buffer | null,
    sendCookies: boolean,
  ): Record<string, string> {
    const out: Record<string, string> = {
      "user-agent": this.userAgent,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
      "accept-encoding": "gzip, deflate, br",
      connection: "close",
    };

    for (const [k, v] of Object.entries(extraHeaders)) {
      const lk = k.toLowerCase();
      if (lk === "cookie" || lk === "host" || lk === "connection") continue;
      out[lk] = v;
    }

    if (sendCookies) {
      const ck = this.getCookieHeader(u.hostname, u.pathname);
      if (ck) out["cookie"] = ck;
    }

    if (bodyBuf !== null) {
      out["content-length"] = String(bodyBuf.byteLength);
    }

    return out;
  }

  private async openProxyTunnel(
    proxyUrl: URL,
    targetHost: string,
    targetPort: number,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<tls.TLSSocket> {
    if (signal?.aborted) {
      throw createAbortError(signal);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let tlsSocket: tls.TLSSocket | undefined;
      const proxyPort = Number(proxyUrl.port) || (proxyUrl.protocol === "https:" ? 443 : 80);
      const connectHeaders: Record<string, string> = {
        Host: `${targetHost}:${targetPort}`,
      };
      if (proxyUrl.username || proxyUrl.password) {
        const auth = Buffer.from(
          `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`,
          "utf8",
        ).toString("base64");
        connectHeaders["Proxy-Authorization"] = `Basic ${auth}`;
      }

      const transport = proxyUrl.protocol === "https:" ? https : http;
      const connectReq = transport.request({
        host: proxyUrl.hostname,
        port: proxyPort,
        method: "CONNECT",
        path: `${targetHost}:${targetPort}`,
        headers: connectHeaders,
        agent: false,
      });

      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      };

      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          connectReq.destroy();
        } catch {
          // Ignore destroy error.
        }
        try {
          tlsSocket?.destroy();
        } catch {
          // Ignore TLS socket destroy error.
        }
        reject(err);
      };

      const onAbort = () => fail(createAbortError(signal));
      signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        fail(
          new MippedError(`Proxy CONNECT timed out after ${timeoutMs}ms.`, {
            code: "PROXY_ERROR",
            preDelivery: true,
          }),
        );
      }, timeoutMs);

      connectReq.on("connect", (res, socket) => {
        if (settled) {
          socket.destroy();
          return;
        }
        if (res.statusCode !== 200) {
          socket.destroy();
          fail(
            new MippedError(`HTTP proxy rejected CONNECT tunnel with HTTP ${res.statusCode ?? 0}.`, {
              code: "PROXY_ERROR",
              status: res.statusCode,
              preDelivery: true,
            }),
          );
          return;
        }
        tlsSocket = tls.connect({
          socket,
          servername: targetHost,
        });
        const connectedSocket = tlsSocket;
        connectedSocket.once("secureConnect", () => {
          if (settled) {
            connectedSocket.destroy();
            return;
          }
          settled = true;
          cleanup();
          resolve(connectedSocket);
        });
        connectedSocket.once("error", (err) => {
          fail(
            new MippedError(`TLS handshake through proxy failed: ${err.message}`, {
              code: "PROXY_ERROR",
              preDelivery: true,
              cause: err,
            }),
          );
        });
      });

      connectReq.on("error", (err) => {
        fail(
          new MippedError(`Proxy connection failed: ${err.message}`, {
            code: "PROXY_ERROR",
            preDelivery: true,
            cause: err,
          }),
        );
      });

      connectReq.end();
    });
  }

  private async singleAttempt(
    urlStr: string,
    method: "GET" | "POST",
    bodyBuf: Buffer | null,
    extraHeaders: Record<string, string>,
    opts: {
      sendCookies: boolean;
      timeoutMs: number;
      maxBytes: number;
      signal?: AbortSignal;
    },
  ): Promise<{ status: number; headers: Record<string, string | string[]>; rawBuf: Buffer }> {
    if (opts.signal?.aborted) {
      throw createAbortError(opts.signal);
    }

    const u = new URL(urlStr);
    const reqPath = u.pathname + u.search;
    const headers = this.buildHeaders(u, extraHeaders, bodyBuf, opts.sendCookies);
    const targetPort = Number(u.port) || (u.protocol === "https:" ? 443 : 80);

    let tunnelSocket: tls.TLSSocket | undefined;
    if (this.proxyUrl && u.protocol === "https:") {
      tunnelSocket = await this.openProxyTunnel(this.proxyUrl, u.hostname, targetPort, opts.timeoutMs, opts.signal);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let socketConnected = Boolean(tunnelSocket);
      let req: http.ClientRequest | undefined;

      const cleanup = () => {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
      };

      const finishErr = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          req?.destroy();
        } catch {
          // Ignore destroy error.
        }
        try {
          tunnelSocket?.destroy();
        } catch {
          // Ignore socket destroy error.
        }
        reject(err);
      };

      const onAbort = () => finishErr(createAbortError(opts.signal));
      opts.signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        finishErr(
          new MippedError(`HTTP request timed out after ${opts.timeoutMs}ms.`, {
            code: "TIMEOUT",
            url: urlStr,
          }),
        );
      }, opts.timeoutMs);

      const handleResponse = (res: http.IncomingMessage) => {
        const status = res.statusCode ?? 0;
        const respHeaders: Record<string, string | string[]> = {};
        for (const [k, v] of Object.entries(res.headers)) {
          if (v === undefined) continue;
          respHeaders[k.toLowerCase()] = Array.isArray(v) ? v.map(String) : String(v);
        }

        const cl = Number(respHeaders["content-length"]);
        if (Number.isFinite(cl) && cl > opts.maxBytes) {
          res.destroy();
          finishErr(
            new MippedError(`Response exceeds byte cap (${cl} > ${opts.maxBytes} bytes).`, {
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
          if (totalBytes > opts.maxBytes) {
            res.destroy();
            finishErr(
              new MippedError(`Response stream exceeded byte cap (${opts.maxBytes} bytes).`, {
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
          cleanup();
          resolve({ status, headers: respHeaders, rawBuf: Buffer.concat(chunks) });
        });

        res.on("close", () => {
          if (!settled && !res.complete) {
            finishErr(
              new MippedError("Connection closed before completing the response.", {
                code: "NETWORK_ERROR",
                url: urlStr,
              }),
            );
          }
        });

        res.on("error", (err) => {
          finishErr(
            new MippedError(`Network stream error: ${err.message}`, {
              code: "NETWORK_ERROR",
              url: urlStr,
              cause: err,
            }),
          );
        });
      };

      if (tunnelSocket) {
        req = https.request(
          {
            host: u.hostname,
            port: targetPort,
            method,
            path: reqPath,
            headers: { host: u.host, ...headers },
            agent: false,
            createConnection: () => tunnelSocket!,
          },
          handleResponse,
        );
      } else if (this.proxyUrl && u.protocol === "http:") {
        const proxyPort = Number(this.proxyUrl.port) || (this.proxyUrl.protocol === "https:" ? 443 : 80);
        const proxyHeaders: Record<string, string> = { host: u.host, ...headers };
        if (this.proxyUrl.username || this.proxyUrl.password) {
          const auth = Buffer.from(
            `${decodeURIComponent(this.proxyUrl.username)}:${decodeURIComponent(this.proxyUrl.password)}`,
            "utf8",
          ).toString("base64");
          proxyHeaders["proxy-authorization"] = `Basic ${auth}`;
        }
        const transport = this.proxyUrl.protocol === "https:" ? https : http;
        req = transport.request(
          {
            host: this.proxyUrl.hostname,
            port: proxyPort,
            method,
            path: urlStr,
            headers: proxyHeaders,
            agent: false,
          },
          handleResponse,
        );
      } else {
        const transport = u.protocol === "https:" ? https : http;
        req = transport.request(
          {
            protocol: u.protocol,
            hostname: u.hostname,
            port: targetPort,
            method,
            path: reqPath,
            headers: { host: u.host, ...headers },
            agent: false,
          },
          handleResponse,
        );
      }

      req.on("socket", (socket) => {
        socket.once("connect", () => {
          socketConnected = true;
        });
        socket.once("secureConnect", () => {
          socketConnected = true;
        });
      });

      req.on("error", (err: NodeJS.ErrnoException) => {
        const isPreDelivery = !socketConnected && typeof err.code === "string" && PRE_DELIVERY_ERR_CODES.has(err.code);
        finishErr(
          new MippedError(`Network request failed: ${err.message}`, {
            code: "NETWORK_ERROR",
            url: urlStr,
            preDelivery: isPreDelivery,
            cause: err,
          }),
        );
      });

      if (bodyBuf !== null) {
        req.write(bodyBuf);
      }
      req.end();
    });
  }

  async request(urlOrPath: string, opts: HttpRequestOptions = {}): Promise<HttpResponse> {
    const method: "GET" | "POST" = opts.method ?? "GET";
    const idempotent = opts.idempotent ?? method === "GET";
    const followRedirects = opts.followRedirects ?? true;
    const sendCookies = opts.sendCookies ?? true;
    const throwOnCloudflare = opts.throwOnCloudflare ?? true;
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;

    // Never auto-retry non-idempotent writes (POST replies, reactions, votes, watches, bookmarks, DMs).
    const maxAttempts = idempotent ? Math.max(1, (opts.retries ?? 2) + 1) : 1;

    const initialUrl = new URL(absolutizeUrl(urlOrPath));
    if (opts.params) {
      for (const [k, v] of Object.entries(opts.params)) {
        if (v !== undefined) {
          initialUrl.searchParams.set(k, String(v));
        }
      }
    }

    let bodyBuf: Buffer | null = null;
    const baseHeaders: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.body !== undefined) {
      if (opts.body instanceof URLSearchParams) {
        bodyBuf = Buffer.from(opts.body.toString(), "utf8");
        if (!Object.keys(baseHeaders).some((k) => k.toLowerCase() === "content-type")) {
          baseHeaders["content-type"] = "application/x-www-form-urlencoded; charset=UTF-8";
        }
      } else if (typeof opts.body === "string") {
        bodyBuf = Buffer.from(opts.body, "utf8");
      } else {
        bodyBuf = opts.body;
      }
    }

    let lastErr: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (opts.signal?.aborted) {
        throw createAbortError(opts.signal);
      }

      const deadline = Date.now() + timeoutMs;
      const attemptGeneration = this.sessionGeneration;
      let currentUrl = initialUrl.toString();
      let currentMethod: "GET" | "POST" = method;
      let currentBody = bodyBuf;
      const currentHeaders: Record<string, string> = { ...baseHeaders };
      const visited = new Set<string>([currentUrl]);

      try {
        for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
          const remainingMs = Math.max(1_000, deadline - Date.now());
          const targetUrl = new URL(currentUrl);
          const allowCookiesOnHop = sendCookies && isMippedCookieHost(targetUrl.hostname);

          const raw = await this.singleAttempt(currentUrl, currentMethod, currentBody, currentHeaders, {
            sendCookies: allowCookiesOnHop,
            timeoutMs: remainingMs,
            maxBytes,
            signal: opts.signal,
          });

          this.absorbSetCookies(raw.headers, targetUrl.hostname, currentUrl, attemptGeneration);

          const locationHeader = headerString(raw.headers, "location").trim() || undefined;
          const isRedirect =
            raw.status === 301 || raw.status === 302 || raw.status === 303 || raw.status === 307 || raw.status === 308;

          if (followRedirects && isRedirect && locationHeader && hop < MAX_REDIRECT_HOPS) {
            const nextUrl = new URL(locationHeader, currentUrl);
            if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
              throw new MippedError(`Blocked redirect to unsupported protocol "${nextUrl.protocol}".`, {
                code: "HTTP_ERROR",
                status: raw.status,
                url: currentUrl,
              });
            }
            // Prevent https -> http downgrade when carrying session cookies on mipped.com
            if (
              targetUrl.protocol === "https:" &&
              nextUrl.protocol === "http:" &&
              isMippedCookieHost(nextUrl.hostname)
            ) {
              nextUrl.protocol = "https:";
            }
            const nextStr = nextUrl.toString();
            if (visited.has(nextStr)) {
              throw new MippedError("Redirect loop detected while contacting mipped.com.", {
                code: "HTTP_ERROR",
                status: raw.status,
                url: nextStr,
              });
            }
            visited.add(nextStr);

            if (raw.status === 303 || ((raw.status === 301 || raw.status === 302) && currentMethod === "POST")) {
              currentMethod = "GET";
              currentBody = null;
              for (const k of Object.keys(currentHeaders)) {
                if (k.toLowerCase() === "content-type") {
                  delete currentHeaders[k];
                }
              }
            }
            currentUrl = nextStr;
            continue;
          }

          const contentEncoding = headerString(raw.headers, "content-encoding") || undefined;
          const decompressed = decompressBuffer(raw.rawBuf, contentEncoding, maxBytes, currentUrl, raw.status);
          const text = decompressed.toString("utf8");

          if (throwOnCloudflare && isCloudflareChallengeResponse(raw.status, raw.headers, text)) {
            throw new MippedError("Mipped / Cloudflare challenged this request.", {
              code: "CLOUDFLARE_CHALLENGE",
              status: raw.status,
              url: currentUrl,
              hint: "Open mipped.com/f/ in your desktop browser, complete any check there, then import fresh cookies (including cf_clearance) and matching User-Agent via My Mipped or Extension Preferences.",
            });
          }

          const retryableStatus = raw.status === 429 || raw.status === 502 || raw.status === 503 || raw.status === 504;
          if (idempotent && retryableStatus && attempt < maxAttempts - 1) {
            await sleepAbortable(650 * 2 ** attempt, opts.signal);
            break;
          }

          return {
            status: raw.status,
            url: initialUrl.toString(),
            finalUrl: currentUrl,
            headers: raw.headers,
            ...(locationHeader ? { location: locationHeader } : {}),
            buffer: decompressed,
            text,
          };
        }
      } catch (err) {
        if (isAbortError(err)) {
          throw err;
        }
        if (
          err instanceof MippedError &&
          (err.code === "CLOUDFLARE_CHALLENGE" || err.code === "SIZE_LIMIT" || err.code === "PROXY_ERROR")
        ) {
          throw err;
        }
        lastErr = err;
        const canRetry = idempotent && attempt < maxAttempts - 1;
        if (canRetry) {
          await sleepAbortable(550 * 2 ** attempt, opts.signal);
          continue;
        }
        throw err;
      }
    }

    if (lastErr) throw lastErr;
    throw new MippedError(`Request failed for ${initialUrl.toString()}`, {
      code: "NETWORK_ERROR",
      url: initialUrl.toString(),
    });
  }

  /** Helper exposing Forum Base origin for referer construction. */
  getForumOrigin(): string {
    return FORUM_BASE;
  }
}
