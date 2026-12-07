import crypto from "node:crypto";
import http from "node:http";
import http2 from "node:http2";
import https from "node:https";
import tls from "node:tls";
import zlib from "node:zlib";
import { dedupeCookies, extractStoredMemberId, hasCoreAuthCookies } from "./cookies";
import {
  type QueryParamsInput,
  type SupportedCharset,
  buildCp1251Query,
  buildUtf8Query,
  decodeResponseBuffer,
  encodeCp1251Bytes,
  encodeCp1251Form,
} from "./encoding";
import { FourPdaError, createAbortError, isAbortError } from "./errors";
import type { CookieEntry, ExtensionPreferences, ResolvedSessionInfo } from "./types";
import { FORUM_BASE, SITE_ORIGIN, absolutizeUrl, isCookieHost } from "./urls";

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";

const PROTECTED_AUTH_COOKIES = new Set(["member_id", "pass_hash"]);
const MAX_REDIRECT_HOPS = 5;
const DEFAULT_TIMEOUT_MS = 22_000;
const DEFAULT_MAX_BYTES = 12 * 1024 * 1024;
const MIN_SEARCH_INTERVAL_MS = 450;

export interface MultipartField {
  name: string;
  value: string | Buffer;
  filename?: string;
  contentType?: string;
}

export interface HttpRequestOptions {
  method?: "GET" | "POST";
  query?: QueryParamsInput;
  queryEncoding?: "cp1251" | "utf8";
  body?: Buffer | string;
  form?: QueryParamsInput;
  formEncoding?: "cp1251" | "utf8";
  multipart?: MultipartField[];
  headers?: Record<string, string>;
  /** Must stay false by default: 4PDA Cloudflare WAF returns 403 on X-Requested-With: XMLHttpRequest. */
  sendXhrHeader?: boolean;
  followRedirects?: boolean;
  decodeCharset?: "auto" | SupportedCharset;
  defaultCharset?: SupportedCharset;
  timeoutMs?: number;
  retries?: number;
  /** Set false for mutating GET endpoints so retries and H2->H1 fallback never replay side effects. */
  idempotent?: boolean;
  sendCookies?: boolean;
  maxBytes?: number;
  paceSearch?: boolean;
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
  charset: SupportedCharset;
}

function decompressBuffer(
  raw: Buffer,
  contentEncoding?: string,
  maxBytes?: number,
  url?: string,
  status?: number,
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
      throw new FourPdaError(`Decompressed response exceeded byte cap (${maxBytes} bytes).`, {
        code: "SIZE_LIMIT",
        url,
        status,
      });
    }
    return raw;
  }
  return raw;
}

function headerString(headers: Record<string, string | string[]>, name: string): string {
  const val = headers[name.toLowerCase()];
  if (Array.isArray(val)) return val.join(", ");
  return val ?? "";
}

function isCloudflareChallenge(status: number, headers: Record<string, string | string[]>, text: string): boolean {
  if (status !== 403 && status !== 503) return false;
  if (headerString(headers, "cf-mitigated").toLowerCase().includes("challenge")) return true;
  return (
    text.includes("_cf_chl_opt") ||
    text.includes("Just a moment...") ||
    text.includes("Всё в порядке, но...") ||
    text.includes("Все в порядке, но...")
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

export function buildMultipartBody(
  fields: MultipartField[],
  encoding: "cp1251" | "utf8" = "cp1251",
): { body: Buffer; contentType: string } {
  const boundary = "----4pdaRaycastBoundary" + crypto.randomBytes(12).toString("hex");
  const chunks: Buffer[] = [];
  const encodeStr = (s: string) => (encoding === "cp1251" ? encodeCp1251Bytes(s) : Buffer.from(s, "utf8"));

  for (const field of fields) {
    chunks.push(Buffer.from(`--${boundary}\r\n`, "ascii"));
    const safeName = field.name.replace(/"/g, "%22");
    if (field.filename !== undefined) {
      const safeFile = field.filename.replace(/"/g, "_");
      chunks.push(
        Buffer.concat([
          Buffer.from(`Content-Disposition: form-data; name="${safeName}"; filename="`, "ascii"),
          encodeStr(safeFile),
          Buffer.from(`"\r\nContent-Type: ${field.contentType || "application/octet-stream"}\r\n\r\n`, "ascii"),
        ]),
      );
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${safeName}"\r\n\r\n`, "ascii"));
    }
    const payload = Buffer.isBuffer(field.value) ? field.value : encodeStr(field.value);
    chunks.push(payload);
    chunks.push(Buffer.from("\r\n", "ascii"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, "ascii"));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

function normalizeProxyUrl(raw: string | undefined): URL | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`);
  } catch {
    throw new FourPdaError("Invalid HTTP Proxy URL in Extension Preferences. Example: http://127.0.0.1:8080", {
      code: "PROXY_ERROR",
      preDelivery: true,
    });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new FourPdaError(
      `Unsupported proxy protocol "${parsed.protocol}". Use an http:// or https:// proxy URL in Extension Preferences.`,
      { code: "PROXY_ERROR", preDelivery: true },
    );
  }
  return parsed;
}

export class FourPdaHttp {
  private sessions = new Map<string, http2.ClientHttp2Session>();
  private jar = new Map<string, CookieEntry>();
  private sessionFingerprint = "";
  private userAgent = DEFAULT_USER_AGENT;
  private proxyUrlRaw = "";
  private authKey = "";
  private memberId?: number;
  private lastSearchAt = 0;
  private searchQueue: Promise<void> = Promise.resolve();

  syncSession(resolved: ResolvedSessionInfo, prefs: ExtensionPreferences): boolean {
    const nextUa = prefs.userAgent?.trim() || DEFAULT_USER_AGENT;
    const nextProxy = prefs.proxyUrl?.trim() || "";
    const changed =
      resolved.fingerprint !== this.sessionFingerprint || nextUa !== this.userAgent || nextProxy !== this.proxyUrlRaw;

    this.userAgent = nextUa;
    this.proxyUrlRaw = nextProxy;

    if (!changed) {
      return false;
    }

    this.sessionFingerprint = resolved.fingerprint;
    this.jar.clear();
    for (const c of dedupeCookies(resolved.cookies)) {
      this.jar.set(c.name, c);
    }
    this.authKey = "";
    this.memberId = resolved.memberId;
    this.close();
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

  getAuthKey(): string {
    return this.authKey;
  }

  getMemberId(): number | undefined {
    return this.memberId;
  }

  getStoredMemberId(): number | undefined {
    if (this.memberId !== undefined && this.memberId > 0) return this.memberId;
    return extractStoredMemberId(Array.from(this.jar.values()));
  }

  setAuthMeta(meta: { authKey?: string; memberId?: number }): void {
    if (meta.authKey) this.authKey = meta.authKey;
    if (meta.memberId !== undefined) this.memberId = meta.memberId;
  }

  getCookieHeader(hostname: string, reqPath = "/"): string {
    if (!isCookieHost(hostname)) return "";
    const nowSec = Math.floor(Date.now() / 1000);
    const pairs: string[] = [];
    for (const c of this.jar.values()) {
      if (!c.value) continue;
      if (c.expires && c.expires < nowSec) continue;
      const cPath = c.path || "/";
      if (!reqPath.startsWith(cPath)) continue;
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join("; ");
  }

  private absorbSetCookies(headers: Record<string, string | string[]>, hostname: string, urlStr: string): void {
    if (!isCookieHost(hostname)) return;
    const rawList = headers["set-cookie"];
    if (!rawList) return;
    const list = Array.isArray(rawList) ? rawList : [rawList];
    const isLogout = /action=logout/i.test(urlStr);

    for (const raw of list) {
      const pair = raw.split(";")[0];
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!name) continue;
      const isDeleting = !value || value === "deleted" || (name === "member_id" && value === "0");
      if (isDeleting) {
        if (PROTECTED_AUTH_COOKIES.has(name) && !isLogout) {
          continue;
        }
        this.jar.delete(name);
      } else {
        this.jar.set(name, { name, value, domain: ".4pda.to", path: "/" });
      }
    }
  }

  private extractAuthMetaFromHtml(html: string): void {
    const md5 =
      html.match(/ipb_md5_check\s*=\s*["']([a-f0-9]{32})["']/i) ||
      html.match(/action=logout[^"'<>]*?[&;]k=([a-f0-9]{32})/i) ||
      html.match(/name=["']auth_key["'][^>]*value=["']([a-f0-9]{32})["']/i);
    if (md5) this.authKey = md5[1];

    const uid = html.match(/c\.member_id\s*=\s*(\d+)/);
    if (uid) {
      const parsed = Number(uid[1]);
      if (parsed > 0) this.memberId = parsed;
    }
  }

  private async waitSearchSlot(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw createAbortError(signal);
    const prev = this.searchQueue;
    let release!: () => void;
    this.searchQueue = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      const waitMs = MIN_SEARCH_INTERVAL_MS - (Date.now() - this.lastSearchAt);
      if (waitMs > 0) {
        await sleepAbortable(waitMs, signal);
      }
      this.lastSearchAt = Date.now();
    } finally {
      release();
    }
  }

  private getSession(origin: string): http2.ClientHttp2Session {
    const existing = this.sessions.get(origin);
    if (existing && !existing.closed && !existing.destroyed) {
      return existing;
    }
    const session = http2.connect(origin);
    session.unref();
    const drop = () => {
      if (this.sessions.get(origin) === session) {
        this.sessions.delete(origin);
      }
    };
    session.on("error", drop);
    session.on("close", drop);
    session.on("goaway", () => {
      drop();
      try {
        session.close();
      } catch {
        // Ignore close error on goaway.
      }
    });
    this.sessions.set(origin, session);
    return session;
  }

  close(): void {
    for (const session of this.sessions.values()) {
      try {
        session.close();
        session.destroy();
      } catch {
        // Ignore shutdown errors.
      }
    }
    this.sessions.clear();
  }

  private buildUrlWithQuery(
    urlOrPath: string,
    query?: QueryParamsInput,
    queryEncoding: "cp1251" | "utf8" = "cp1251",
  ): string {
    const abs = absolutizeUrl(urlOrPath, FORUM_BASE);
    if (!query) return abs;
    const qs = queryEncoding === "utf8" ? buildUtf8Query(query) : buildCp1251Query(query);
    if (!qs) return abs;
    const hashIdx = abs.indexOf("#");
    const base = hashIdx >= 0 ? abs.slice(0, hashIdx) : abs;
    const hash = hashIdx >= 0 ? abs.slice(hashIdx) : "";
    const sep = base.includes("?") ? (base.endsWith("?") || base.endsWith("&") ? "" : "&") : "?";
    return `${base}${sep}${qs}${hash}`;
  }

  private buildCommonHeaders(
    u: URL,
    extraHeaders: Record<string, string>,
    bodyBuf: Buffer | null,
    opts: { sendCookies: boolean; sendXhrHeader: boolean },
  ): Record<string, string> {
    const out: Record<string, string> = {
      "user-agent": this.getUserAgent(),
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7",
      "accept-encoding": "gzip, deflate, br",
    };

    for (const [k, v] of Object.entries(extraHeaders)) {
      const lk = k.toLowerCase();
      if (lk === "x-requested-with" && !opts.sendXhrHeader) continue;
      if (lk === "cookie" || lk === "host" || lk === "connection") continue;
      out[lk] = v;
    }

    if (opts.sendXhrHeader && !out["x-requested-with"]) {
      out["x-requested-with"] = "XMLHttpRequest";
    }

    if (opts.sendCookies) {
      const ck = this.getCookieHeader(u.hostname, u.pathname);
      if (ck) out["cookie"] = ck;
    }

    if (bodyBuf !== null) {
      out["content-length"] = String(bodyBuf.byteLength);
    }

    return out;
  }

  private async singleH2Attempt(
    urlStr: string,
    method: "GET" | "POST",
    bodyBuf: Buffer | null,
    extraHeaders: Record<string, string>,
    opts: {
      sendCookies: boolean;
      sendXhrHeader: boolean;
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
    const baseHeaders = this.buildCommonHeaders(u, extraHeaders, bodyBuf, opts);
    const h2Headers: http2.OutgoingHttpHeaders = {
      ":method": method,
      ":path": reqPath,
      ...baseHeaders,
    };

    return new Promise((resolve, reject) => {
      let session: http2.ClientHttp2Session;
      try {
        session = this.getSession(u.origin);
      } catch (err) {
        reject(err);
        return;
      }

      let settled = false;
      let ended = false;

      const req = session.request(h2Headers);

      const cleanup = () => {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", onAbort);
      };

      const finishErr = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const onAbort = () => {
        try {
          req.close(http2.constants.NGHTTP2_CANCEL);
        } catch {
          // Ignore stream cancel error.
        }
        finishErr(createAbortError(opts.signal));
      };

      opts.signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        try {
          req.close(http2.constants.NGHTTP2_CANCEL);
        } catch {
          // Ignore cancel error on timeout.
        }
        finishErr(
          new FourPdaError(`HTTP/2 request timed out after ${opts.timeoutMs}ms`, { code: "TIMEOUT", url: urlStr }),
        );
      }, opts.timeoutMs);

      let status = 0;
      const respHeaders: Record<string, string | string[]> = {};
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      req.on("response", (headers) => {
        status = Number(headers[":status"] || 0);
        for (const [k, v] of Object.entries(headers)) {
          if (k.startsWith(":") || v === undefined) continue;
          respHeaders[k.toLowerCase()] = Array.isArray(v) ? v.map(String) : String(v);
        }
        const cl = Number(respHeaders["content-length"]);
        if (Number.isFinite(cl) && cl > opts.maxBytes) {
          try {
            req.close(http2.constants.NGHTTP2_CANCEL);
          } catch {
            // Ignore close error.
          }
          finishErr(
            new FourPdaError(`Response exceeds byte cap (${cl} > ${opts.maxBytes} bytes).`, {
              code: "SIZE_LIMIT",
              url: urlStr,
              status,
            }),
          );
        }
      });

      req.on("data", (chunk: Buffer) => {
        if (settled) return;
        totalBytes += chunk.byteLength;
        if (totalBytes > opts.maxBytes) {
          try {
            req.close(http2.constants.NGHTTP2_CANCEL);
          } catch {
            // Ignore close error.
          }
          finishErr(
            new FourPdaError(`Response stream exceeded byte cap (${opts.maxBytes} bytes).`, {
              code: "SIZE_LIMIT",
              url: urlStr,
              status,
            }),
          );
          return;
        }
        chunks.push(chunk);
      });

      req.on("end", () => {
        ended = true;
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ status, headers: respHeaders, rawBuf: Buffer.concat(chunks) });
      });

      req.on("close", () => {
        if (!settled && !ended) {
          finishErr(
            new FourPdaError("HTTP/2 stream closed before completing the response.", {
              code: "NETWORK_ERROR",
              url: urlStr,
            }),
          );
        }
      });

      req.on("error", (err) => {
        finishErr(err);
      });

      if (bodyBuf !== null) {
        req.write(bodyBuf);
      }
      req.end();
    });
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
        connectReq.destroy();
        reject(err);
      };

      const onAbort = () => {
        fail(createAbortError(signal));
      };
      signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        fail(new FourPdaError(`Proxy CONNECT timed out after ${timeoutMs}ms.`, { code: "PROXY_ERROR" }));
      }, timeoutMs);

      connectReq.on("connect", (res, socket) => {
        if (settled) {
          socket.destroy();
          return;
        }
        if (res.statusCode !== 200) {
          socket.destroy();
          fail(
            new FourPdaError(`HTTP proxy rejected CONNECT tunnel with HTTP ${res.statusCode ?? 0}.`, {
              code: "PROXY_ERROR",
              status: res.statusCode,
            }),
          );
          return;
        }
        const tlsSocket = tls.connect({
          socket,
          servername: targetHost,
        });
        tlsSocket.once("secureConnect", () => {
          if (settled) {
            tlsSocket.destroy();
            return;
          }
          settled = true;
          cleanup();
          resolve(tlsSocket);
        });
        tlsSocket.once("error", (err) => {
          fail(new FourPdaError(`TLS handshake through proxy failed: ${err.message}`, { code: "PROXY_ERROR" }));
        });
      });

      connectReq.on("error", (err) => {
        fail(new FourPdaError(`Proxy connection failed: ${err.message}`, { code: "PROXY_ERROR", preDelivery: true }));
      });

      connectReq.end();
    });
  }

  private async singleH1Attempt(
    urlStr: string,
    method: "GET" | "POST",
    bodyBuf: Buffer | null,
    extraHeaders: Record<string, string>,
    opts: {
      sendCookies: boolean;
      sendXhrHeader: boolean;
      timeoutMs: number;
      maxBytes: number;
      proxyUrl?: URL | null;
      signal?: AbortSignal;
    },
  ): Promise<{ status: number; headers: Record<string, string | string[]>; rawBuf: Buffer }> {
    if (opts.signal?.aborted) {
      throw createAbortError(opts.signal);
    }

    const u = new URL(urlStr);
    const reqPath = u.pathname + u.search;
    const headers: Record<string, string> = {
      ...this.buildCommonHeaders(u, extraHeaders, bodyBuf, opts),
      connection: "close",
    };

    const targetPort = Number(u.port) || (u.protocol === "https:" ? 443 : 80);
    let tunnelSocket: tls.TLSSocket | undefined;
    if (opts.proxyUrl && u.protocol === "https:") {
      tunnelSocket = await this.openProxyTunnel(opts.proxyUrl, u.hostname, targetPort, opts.timeoutMs, opts.signal);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let req: http.ClientRequest;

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

      const onAbort = () => {
        finishErr(createAbortError(opts.signal));
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });

      const timer = setTimeout(() => {
        finishErr(
          new FourPdaError(`HTTP request timed out after ${opts.timeoutMs}ms`, { code: "TIMEOUT", url: urlStr }),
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
            new FourPdaError(`Response exceeds byte cap (${cl} > ${opts.maxBytes} bytes).`, {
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
              new FourPdaError(`Response stream exceeded byte cap (${opts.maxBytes} bytes).`, {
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
              new FourPdaError("Connection closed before completing the response.", {
                code: "NETWORK_ERROR",
                url: urlStr,
              }),
            );
          }
        });

        res.on("error", (err) => {
          finishErr(err);
        });
      };

      if (tunnelSocket) {
        req = https.request(
          {
            hostname: u.hostname,
            port: targetPort,
            path: reqPath,
            method,
            headers,
            agent: false,
            createConnection: () => tunnelSocket!,
          },
          handleResponse,
        );
      } else if (opts.proxyUrl && u.protocol === "http:") {
        const proxyPort = Number(opts.proxyUrl.port) || (opts.proxyUrl.protocol === "https:" ? 443 : 80);
        const proxyHeaders: Record<string, string> = { ...headers, host: u.host };
        if (opts.proxyUrl.username || opts.proxyUrl.password) {
          const auth = Buffer.from(
            `${decodeURIComponent(opts.proxyUrl.username)}:${decodeURIComponent(opts.proxyUrl.password)}`,
            "utf8",
          ).toString("base64");
          proxyHeaders["proxy-authorization"] = `Basic ${auth}`;
        }
        const transport = opts.proxyUrl.protocol === "https:" ? https : http;
        req = transport.request(
          {
            hostname: opts.proxyUrl.hostname,
            port: proxyPort,
            path: urlStr,
            method,
            headers: proxyHeaders,
            agent: false,
          },
          handleResponse,
        );
      } else {
        const transport = u.protocol === "https:" ? https : http;
        req = transport.request(
          {
            hostname: u.hostname,
            port: targetPort,
            path: reqPath,
            method,
            headers,
            agent: false,
          },
          handleResponse,
        );
      }

      req.on("error", (err) => {
        finishErr(err);
      });

      if (bodyBuf !== null) {
        req.write(bodyBuf);
      }
      req.end();
    });
  }

  async request(urlOrPath: string, opts?: HttpRequestOptions): Promise<HttpResponse> {
    if (opts?.signal?.aborted) {
      throw createAbortError(opts.signal);
    }

    if (opts?.paceSearch) {
      await this.waitSearchSlot(opts.signal);
    }

    const proxyUrl = normalizeProxyUrl(this.proxyUrlRaw);
    const startUrl = this.buildUrlWithQuery(urlOrPath, opts?.query, opts?.queryEncoding ?? "cp1251");
    let currentUrl = startUrl;
    let currentMethod: "GET" | "POST" = opts?.method ?? "GET";
    const extraHeaders: Record<string, string> = { ...(opts?.headers || {}) };

    let bodyBuf: Buffer | null = null;
    if (opts?.multipart) {
      const built = buildMultipartBody(opts.multipart, opts.formEncoding ?? "cp1251");
      bodyBuf = built.body;
      if (!extraHeaders["content-type"] && !extraHeaders["Content-Type"]) {
        extraHeaders["content-type"] = built.contentType;
      }
    } else if (opts?.form) {
      const encoded = opts.formEncoding === "utf8" ? buildUtf8Query(opts.form) : encodeCp1251Form(opts.form);
      bodyBuf = Buffer.from(encoded, "ascii");
      if (!extraHeaders["content-type"] && !extraHeaders["Content-Type"]) {
        extraHeaders["content-type"] = "application/x-www-form-urlencoded";
      }
    } else if (opts?.body !== undefined) {
      bodyBuf = Buffer.isBuffer(opts.body) ? opts.body : Buffer.from(opts.body, "utf8");
    }

    if (currentMethod === "POST" && !extraHeaders["origin"] && !extraHeaders["Origin"]) {
      const u = new URL(currentUrl);
      if (isCookieHost(u.hostname)) {
        extraHeaders["origin"] = SITE_ORIGIN;
      }
    }

    const followRedirects = opts?.followRedirects ?? true;
    // Never automatically retry or H2->H1 replay mutating requests (POST or non-idempotent GET).
    const requestIsIdempotent = opts?.idempotent ?? currentMethod === "GET";
    const maxAttempts = requestIsIdempotent && currentMethod === "GET" ? Math.max(1, opts?.retries ?? 2) : 1;
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxBytes = opts?.maxBytes ?? DEFAULT_MAX_BYTES;
    const sendCookies = opts?.sendCookies ?? true;
    const sendXhrHeader = opts?.sendXhrHeader ?? false;
    const throwOnCloudflare = opts?.throwOnCloudflare ?? true;

    const visitedUrls = new Set<string>([currentUrl]);

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      let attemptRes: { status: number; headers: Record<string, string | string[]>; rawBuf: Buffer } | null = null;
      let lastErr: unknown;

      const canReplayHop = requestIsIdempotent && currentMethod === "GET";
      const hopMaxAttempts = canReplayHop ? maxAttempts : 1;

      for (let attempt = 0; attempt < hopMaxAttempts; attempt++) {
        if (opts?.signal?.aborted) {
          throw createAbortError(opts.signal);
        }

        try {
          const curParsed = new URL(currentUrl);
          const useH2 = !proxyUrl && curParsed.protocol === "https:";
          let r: { status: number; headers: Record<string, string | string[]>; rawBuf: Buffer };

          if (useH2) {
            try {
              r = await this.singleH2Attempt(currentUrl, currentMethod, bodyBuf, extraHeaders, {
                sendCookies,
                sendXhrHeader,
                timeoutMs,
                maxBytes,
                signal: opts?.signal,
              });
            } catch (h2Err) {
              // Fallback to HTTPS/1.1 ONLY for idempotent read-only GETs with retry budget > 1 — never replay writes.
              if (
                canReplayHop &&
                hopMaxAttempts > 1 &&
                !isAbortError(h2Err) &&
                !(h2Err instanceof FourPdaError && h2Err.code === "SIZE_LIMIT")
              ) {
                this.dropOriginSession(curParsed.origin);
                r = await this.singleH1Attempt(currentUrl, currentMethod, bodyBuf, extraHeaders, {
                  sendCookies,
                  sendXhrHeader,
                  timeoutMs,
                  maxBytes,
                  proxyUrl: null,
                  signal: opts?.signal,
                });
              } else {
                throw h2Err;
              }
            }
          } else {
            r = await this.singleH1Attempt(currentUrl, currentMethod, bodyBuf, extraHeaders, {
              sendCookies,
              sendXhrHeader,
              timeoutMs,
              maxBytes,
              proxyUrl,
              signal: opts?.signal,
            });
          }

          if (
            canReplayHop &&
            (r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504) &&
            attempt < hopMaxAttempts - 1
          ) {
            await sleepAbortable(650 * 2 ** attempt, opts?.signal);
            continue;
          }
          attemptRes = r;
          break;
        } catch (err) {
          lastErr = err;
          if (isAbortError(err)) {
            throw err;
          }
          if (err instanceof FourPdaError && (err.code === "SIZE_LIMIT" || err.code === "PROXY_ERROR")) {
            throw err;
          }
          try {
            this.dropOriginSession(new URL(currentUrl).origin);
          } catch {
            // Ignore malformed URL cleanup.
          }
          if (canReplayHop && attempt < hopMaxAttempts - 1) {
            await sleepAbortable(550 * 2 ** attempt, opts?.signal);
            continue;
          }
          throw err;
        }
      }

      if (!attemptRes) {
        throw lastErr instanceof Error
          ? lastErr
          : new FourPdaError(`Request failed: ${currentUrl}`, { code: "NETWORK_ERROR", url: currentUrl });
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
        const nextUrl = absolutizeUrl(location, currentUrl);
        const nextUrlObj = new URL(nextUrl);

        if (nextUrlObj.protocol !== "https:" && nextUrlObj.protocol !== "http:") {
          throw new FourPdaError(`Blocked unsupported redirect scheme "${nextUrlObj.protocol}".`, {
            code: "INVALID_URL",
            url: nextUrl,
          });
        }
        if (curUrlObj.protocol === "https:" && nextUrlObj.protocol === "http:" && sendCookies) {
          throw new FourPdaError("Blocked insecure HTTPS-to-HTTP redirect while session cookies are enabled.", {
            code: "INVALID_URL",
            url: nextUrl,
          });
        }
        if (visitedUrls.has(nextUrl)) {
          throw new FourPdaError("Detected redirect loop while loading 4PDA.", {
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
      if (buffer.byteLength > maxBytes) {
        throw new FourPdaError(`Decompressed response exceeded byte cap (${buffer.byteLength} > ${maxBytes} bytes).`, {
          code: "SIZE_LIMIT",
          url: currentUrl,
          status: attemptRes.status,
        });
      }

      let charset: SupportedCharset = opts?.defaultCharset ?? "windows-1251";
      let text: string;
      if (opts?.decodeCharset && opts.decodeCharset !== "auto") {
        charset = opts.decodeCharset;
        text = new TextDecoder(charset).decode(buffer);
      } else {
        const decoded = decodeResponseBuffer(buffer, contentType, opts?.defaultCharset ?? "windows-1251");
        text = decoded.text;
        charset = decoded.charset;
      }

      if (throwOnCloudflare && isCloudflareChallenge(attemptRes.status, attemptRes.headers, text)) {
        const isSearch = /[?&]act=search\b/i.test(currentUrl);
        let hint: string;
        if (isSearch && !this.hasAuthCookies()) {
          hint =
            "4PDA forum search challenged this guest session. Open 4pda.to in any desktop browser, sign in, and copy your cookies (raw Cookie header, Cookie-Editor JSON, or Netscape cookies.txt) into My 4PDA -> Configure Session Cookies or Extension Preferences.";
        } else if (currentMethod === "POST") {
          hint =
            "Cloudflare challenged this POST action. Visit 4pda.to in your browser to refresh your cf_clearance cookie and paste the updated cookies (along with your browser's User-Agent in Extension Preferences if needed).";
        } else {
          hint =
            "Cloudflare returned a verification challenge (HTTP 403/503). Open 4pda.to in your browser to pass verification, then update your cookies (including cf_clearance) and matching optional User-Agent in My 4PDA or Extension Preferences.";
        }
        throw new FourPdaError(hint, {
          status: attemptRes.status,
          code: "CLOUDFLARE_CHALLENGE",
          url: currentUrl,
        });
      }

      if (isCookieHost(curUrlObj.hostname) && attemptRes.status >= 200 && attemptRes.status < 300) {
        this.extractAuthMetaFromHtml(text);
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

    throw new FourPdaError(`Exceeded maximum redirect hops (${MAX_REDIRECT_HOPS}).`, {
      code: "TOO_MANY_REDIRECTS",
      url: currentUrl,
    });
  }

  private dropOriginSession(origin: string): void {
    const s = this.sessions.get(origin);
    if (s) {
      this.sessions.delete(origin);
      try {
        s.destroy();
      } catch {
        // Ignore destroy error.
      }
    }
  }

  private assertSuccessStatus(res: HttpResponse, actionLabel: string): HttpResponse {
    if (res.status < 200 || res.status >= 400) {
      throw new FourPdaError(`HTTP ${res.status} ${actionLabel} ${res.finalUrl}`, {
        status: res.status,
        code: "HTTP_ERROR",
        url: res.finalUrl,
      });
    }
    return res;
  }

  async getHtml(urlOrPath: string, opts?: Omit<HttpRequestOptions, "method">): Promise<HttpResponse> {
    const res = await this.request(urlOrPath, { ...opts, method: "GET" });
    return this.assertSuccessStatus(res, "fetching");
  }

  async postForm(
    urlOrPath: string,
    form: QueryParamsInput,
    opts?: Omit<HttpRequestOptions, "method" | "form">,
  ): Promise<HttpResponse> {
    const res = await this.request(urlOrPath, { ...opts, method: "POST", form, retries: 1, idempotent: false });
    return this.assertSuccessStatus(res, "posting to");
  }

  async postMultipart(
    urlOrPath: string,
    multipart: MultipartField[],
    opts?: Omit<HttpRequestOptions, "method" | "multipart">,
  ): Promise<HttpResponse> {
    const res = await this.request(urlOrPath, { ...opts, method: "POST", multipart, retries: 1, idempotent: false });
    return this.assertSuccessStatus(res, "posting to");
  }
}
