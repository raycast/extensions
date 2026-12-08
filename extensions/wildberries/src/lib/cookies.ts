import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorage } from "@raycast/api";
import type { ExtensionPreferences, TlsBrowserProfile } from "../types/wildberries";
import { WbError } from "./format";
import { tryNormalizeGeoDest } from "./urls";

export const SESSION_STORAGE_KEY = "wildberries-session-v1";
export const COOKIE_OVERLAY_STORAGE_KEY = "wildberries-cookie-overlay-v1";
export const DEVICE_ID_STORAGE_KEY = "wildberries-device-id-v1";

export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: string;
  expires?: number;
  partitioned?: boolean;
}

export interface StoredGeoMeta {
  dest?: number;
  destinations?: number[];
  currency?: string;
  locale?: string;
}

export interface StoredAccountMeta {
  authenticated: boolean;
  wbaasReachable?: boolean;
  userName?: string;
  walletDiscountPct?: number;
  dest?: number;
  verifiedAt: string;
}

export interface JwtMeta {
  valid: boolean;
  alg?: string;
  typ?: string;
  iat?: string;
  exp?: string;
  expUnix?: number;
  expired: boolean;
  hasSub: boolean;
}

export interface WbaasTokenMeta {
  valid: boolean;
  userAgent?: string;
  browserFamily?: TlsBrowserProfile;
  expiresAt?: string;
  expiresAtUnix?: number;
  refreshAt?: string;
  expired: boolean;
  reusable?: boolean;
}

export interface StoredSessionBundle {
  cookies: StoredCookie[];
  bearerToken?: string;
  sessionId?: string;
  userAgent?: string;
  browserFamily?: TlsBrowserProfile;
  proxy?: string;
  geo?: StoredGeoMeta;
  routeMapping?: Record<string, string>;
  importedAt?: string;
  updatedAt: string;
  account?: StoredAccountMeta;
}

export interface CookieOverlayRecord {
  sourceFp: string;
  cookies: StoredCookie[];
  bearerToken?: string;
  updatedAt: string;
}

export interface ActiveCookieResolution {
  cookies: StoredCookie[];
  bearerToken?: string;
  sessionId?: string;
  geo?: StoredGeoMeta;
  routeMapping?: Record<string, string>;
  source: "local_storage" | "preference" | "cookie_file" | "none";
  sourceLabel: string;
  sourceFp: string;
  hasOverlay?: boolean;
  userAgent?: string;
  proxy?: string;
  importedAt?: string;
  updatedAt?: string;
  fileMtimeMs?: number;
  account?: StoredAccountMeta;
  fileError?: string;
  filePath?: string;
}

export interface CookieSummary {
  hasCookies: boolean;
  authenticated: boolean;
  hasBearerToken: boolean;
  hasAntibotCookies: boolean;
  wbaasExpired: boolean;
  wbaasMeta?: WbaasTokenMeta;
  jwtMeta?: JwtMeta;
  cookieCount: number;
  cookieNames: string[];
  domains: string[];
  source: ActiveCookieResolution["source"];
  sourceLabel: string;
  filePath?: string;
  fileError?: string;
  updatedAt?: string;
  earliestAuthExpiry?: string;
  account?: StoredAccountMeta;
}

export const CORE_AUTH_COOKIE_NAMES: ReadonlySet<string> = new Set([
  "wbid-sdk-access-token",
  "wbx-validation-key",
  "wbid-sdk-validation-key",
  "wbid-sdk-refresh",
  "wbid-sdk-id-token",
  "wbid-refresh",
  "wbid-validation-key",
  "WBTokenV3",
  "WILDAUTHNEW_V3",
]);

export const AUTH_ROTATION_COOKIE_NAMES: ReadonlySet<string> = new Set([
  "wbid-sdk-access-token",
  "wbid-sdk-refresh",
  "wbid-sdk-id-token",
  "wbx-validation-key",
  "wbid-sdk-validation-key",
  "wbid-refresh",
  "wbid-validation-key",
  "WBTokenV3",
  "WILDAUTHNEW_V3",
]);

export const ANTIBOT_COOKIE_NAMES: ReadonlySet<string> = new Set(["x_wbaas_token", "routeb", "__cf_bm"]);

export const DEFAULT_FIREFOX_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:151.0) Gecko/20100101 Firefox/151.0";

export const DEFAULT_CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";

const WB_DOMAIN_RE = /(?:^|\.)(?:wildberries\.ru|wb\.ru|wbbasket\.ru|wbstatic\.net)$/i;
const REJECTED_SET_COOKIE_STATUSES: ReadonlySet<number> = new Set([307, 401, 403, 429, 498]);

export function getDefaultUserAgent(profile: TlsBrowserProfile = "firefox"): string {
  return profile === "chrome" ? DEFAULT_CHROME_UA : DEFAULT_FIREFOX_UA;
}

export function inferTlsBrowserFromUserAgent(userAgent?: string): TlsBrowserProfile | null {
  const ua = userAgent?.trim();
  if (!ua) return null;
  if (/firefox\//i.test(ua)) return "firefox";
  if (/(?:chrome|chromium|crios|edg|edga|edgios|opr|opera|vivaldi|brave)\//i.test(ua)) return "chrome";
  return null;
}

export function expandHomePath(p: string): string {
  const trimmed = p.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

/** Returns a lightweight mtime+size stamp for `cookieFilePath` to detect external refreshes. */
export function getCookieFileStatStamp(filePath?: string): string {
  const trimmed = filePath?.trim();
  if (!trimmed) return "";
  try {
    const stat = fs.statSync(expandHomePath(trimmed));
    if (!stat.isFile()) return "";
    return `${Math.floor(stat.mtimeMs)}:${stat.size}`;
  } catch {
    return "";
  }
}

export function isWbDomain(domain: string | undefined | null): boolean {
  if (!domain) return false;
  const cleaned = domain.trim().replace(/^\.+/, "").toLowerCase();
  if (!cleaned) return false;
  return WB_DOMAIN_RE.test(cleaned);
}

/**
 * Preserves exact host-only vs leading-dot domain distinction per RFC 6265.
 * Never collapses `www.wildberries.ru` into `.wildberries.ru`.
 */
export function normalizeCookieDomain(domain: string | undefined | null, fallback = "www.wildberries.ru"): string {
  if (!domain) return fallback;
  const cleaned = domain.trim().toLowerCase();
  if (!cleaned) return fallback;
  if (cleaned.startsWith("..")) {
    return `.${cleaned.replace(/^\.+/, "")}`;
  }
  return cleaned;
}

export function defaultDomainForWbCookieName(name: string): string {
  const low = name.toLowerCase();
  if (low === "wbx-validation-key") return ".wildberries.ru";
  if (low === "wbid-refresh" || low === "wbid-validation-key") return ".id.wb.ru";
  return "www.wildberries.ru";
}

export function normalizeEpochSeconds(raw: unknown): number | undefined {
  if (typeof raw !== "number" && typeof raw !== "string") return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  if (num > 1e14) return Math.floor(num / 1e6);
  if (num > 1e11) return Math.floor(num / 1e3);
  return Math.floor(num);
}

export function isCookieExpired(
  cookie: Pick<StoredCookie, "expires">,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  return typeof cookie.expires === "number" && cookie.expires > 0 && cookie.expires <= nowSec;
}

/**
 * Safely decodes non-secret structural metadata from a WB ID Bearer JWT.
 * Never exposes raw token strings, phone numbers, names, or validation keys.
 */
export function decodeJwtMeta(jwt: string | undefined | null, nowSec = Math.floor(Date.now() / 1000)): JwtMeta | null {
  if (typeof jwt !== "string") return null;
  const trimmed = jwt
    .trim()
    .replace(/^Bearer\s+/i, "")
    .trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3) return null;
  if (parts.some((p) => p.length < 4 || !/^[A-Za-z0-9_-]+$/.test(p))) return null;

  try {
    const hdr = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as Record<string, unknown>;
    const pay = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
    if (!hdr || typeof hdr !== "object" || !pay || typeof pay !== "object") return null;
    if (!hdr.alg && !hdr.typ) return null;

    const iatUnix = normalizeEpochSeconds(pay.iat);
    const expUnix = normalizeEpochSeconds(pay.exp);
    const expired = expUnix !== undefined ? expUnix <= nowSec : false;
    const rawSub = pay.sub;
    const hasSub =
      (typeof rawSub === "string" && rawSub.trim().length > 0) ||
      (typeof rawSub === "number" && Number.isFinite(rawSub));

    return {
      valid: true,
      ...(typeof hdr.alg === "string" ? { alg: hdr.alg } : {}),
      ...(typeof hdr.typ === "string" ? { typ: hdr.typ } : {}),
      ...(iatUnix !== undefined ? { iat: new Date(iatUnix * 1000).toISOString() } : {}),
      ...(expUnix !== undefined ? { exp: new Date(expUnix * 1000).toISOString(), expUnix } : {}),
      expired,
      hasSub,
    };
  } catch {
    return null;
  }
}

/**
 * Decodes the 4th base64 segment of `x_wbaas_token` in memory to extract the exact signed
 * `User-Agent`, `browserFamily`, and `expiresAt`. Never exposes the bound IP or raw token bytes.
 */
export function extractWbaasMeta(
  token: string | undefined | null,
  nowSec = Math.floor(Date.now() / 1000),
): WbaasTokenMeta | null {
  if (typeof token !== "string") return null;
  const trimmed = token.trim();
  const segments = trimmed.split(".");
  if (segments.length < 4) return null;
  const payloadB64 = segments[3];
  if (!payloadB64 || payloadB64.length < 16) return null;

  let decoded: string;
  try {
    const normalized = payloadB64.replace(/-/g, "+").replace(/_/g, "/");
    decoded = Buffer.from(normalized, "base64").toString("utf8");
  } catch {
    return null;
  }

  const fields = decoded.split("|");
  if (fields.length < 4) return null;

  let userAgent: string | undefined;
  let browserFamily: TlsBrowserProfile | undefined;
  let reusable: boolean | undefined;
  const unixSecCandidates: Array<{ idx: number; sec: number }> = [];

  for (let i = 0; i < fields.length; i++) {
    const f = fields[i].trim();
    if (!f) continue;
    if (!userAgent && /^Mozilla\/5\.0\s*\(/.test(f) && f.length <= 400) {
      userAgent = f;
      if (/\bFirefox\/\d+/i.test(f)) {
        browserFamily = "firefox";
      } else if (/\b(?:Chrome|Edg|CriOS|AppleWebKit)\//i.test(f)) {
        browserFamily = "chrome";
      }
      continue;
    }
    if (f.toLowerCase() === "reusable") {
      reusable = true;
      continue;
    }
    if (f.toLowerCase() === "once") {
      reusable = false;
      continue;
    }
    if (/^\d{10}$/.test(f)) {
      const n = Number.parseInt(f, 10);
      if (n >= 1_600_000_000 && n <= 4_102_444_800) {
        unixSecCandidates.push({ idx: i, sec: n });
      }
    }
  }

  const hardExp =
    unixSecCandidates.find((c) => c.idx === 3)?.sec ??
    (unixSecCandidates.length > 0 ? Math.max(...unixSecCandidates.map((c) => c.sec)) : undefined);
  const softRefresh =
    unixSecCandidates.find((c) => c.idx === 9)?.sec ?? unixSecCandidates.find((c) => c.sec !== hardExp)?.sec;

  if (!userAgent && hardExp === undefined) return null;

  return {
    valid: true,
    ...(userAgent ? { userAgent } : {}),
    ...(browserFamily ? { browserFamily } : {}),
    ...(hardExp !== undefined ? { expiresAt: new Date(hardExp * 1000).toISOString(), expiresAtUnix: hardExp } : {}),
    ...(softRefresh !== undefined ? { refreshAt: new Date(softRefresh * 1000).toISOString() } : {}),
    expired: hardExp !== undefined ? hardExp <= nowSec : false,
    ...(reusable !== undefined ? { reusable } : {}),
  };
}

function extract32Hex(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .replace(/^site_/i, "")
    .replace(/-/g, "")
    .toLowerCase();
  return /^[0-9a-f]{32}$/.test(cleaned) ? cleaned : null;
}

/** Derives a stable Wildberries `deviceid` header (`site_<32hex>`) from session metadata or cookies. */
export function deriveDeviceIdFromInputs(
  sessionId: string | undefined,
  cookies: readonly StoredCookie[],
  fallbackId?: string,
): string {
  const fromSession = extract32Hex(sessionId);
  if (fromSession) return `site_${fromSession}`;

  const wbDeviceCookie =
    cookies.find((c) => c.name === "device_id" && c.domain === "www.wildberries.ru")?.value ||
    cookies.find((c) => c.name === "device_id")?.value;
  const fromCookie = extract32Hex(wbDeviceCookie);
  if (fromCookie) return `site_${fromCookie}`;

  const fromFallback = extract32Hex(fallbackId);
  if (fromFallback) return `site_${fromFallback}`;

  return `site_${crypto.randomUUID().replace(/-/g, "").toLowerCase()}`;
}

export async function getOrCreatePersistentDeviceId(): Promise<string> {
  try {
    const existing = await LocalStorage.getItem<string>(DEVICE_ID_STORAGE_KEY);
    const hex = extract32Hex(existing);
    if (hex) return `site_${hex}`;
  } catch {
    // ignore read failure
  }
  const generated = `site_${crypto.randomUUID().replace(/-/g, "").toLowerCase()}`;
  try {
    await LocalStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
  } catch {
    // ignore write failure
  }
  return generated;
}

export function sanitizeGeoMeta(raw: unknown): StoredGeoMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;

  let destinations: number[] | undefined;
  if (Array.isArray(obj.destinations)) {
    const nums = obj.destinations
      .map((x) => tryNormalizeGeoDest(x as number | string))
      .filter((n): n is number => n !== null);
    if (nums.length > 0) destinations = nums;
  }

  let dest = tryNormalizeGeoDest(obj.dest as number | string) ?? undefined;
  if (dest === undefined && typeof obj.xinfo === "string") {
    const m = obj.xinfo.match(/(?:^|&)dest=(-?\d+)(?:&|$)/);
    if (m) dest = tryNormalizeGeoDest(m[1]) ?? undefined;
  }
  if (dest === undefined && destinations && destinations.length > 0) {
    dest = destinations[destinations.length - 1];
  }

  const currency =
    typeof obj.currency === "string" && /^[A-Za-z]{3}$/.test(obj.currency.trim())
      ? obj.currency.trim().toLowerCase()
      : undefined;
  const locale =
    typeof obj.locale === "string" && /^[A-Za-z]{2}(?:-[A-Za-z]{2})?$/.test(obj.locale.trim())
      ? obj.locale.trim().toLowerCase()
      : undefined;

  if (!destinations && dest === undefined && !currency && !locale) return undefined;
  return {
    ...(destinations ? { destinations } : {}),
    ...(dest !== undefined ? { dest } : {}),
    ...(currency ? { currency } : {}),
    ...(locale ? { locale } : {}),
  };
}

function sanitizeRouteMapping(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 128) break;
    if (!/^[A-Za-z0-9_-]{1,16}$/.test(k)) continue;
    if (typeof v !== "string") continue;
    const host = v.trim().toLowerCase();
    if (!host || host.length > 96 || !/^[a-z0-9.-]+$/.test(host)) continue;
    if (!host.includes("wbbasket") && !host.includes("basket")) continue;
    out[k] = host;
    count++;
  }
  return count > 0 ? out : undefined;
}

export function dedupeCookies(list: StoredCookie[], nowSec = Math.floor(Date.now() / 1000)): StoredCookie[] {
  const byScope = new Map<string, StoredCookie>();
  for (const c of list) {
    const name = c.name?.trim();
    const value = typeof c.value === "string" ? c.value.trim() : "";
    if (!name || !value) continue;
    if (/[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) continue;
    if (!isWbDomain(c.domain)) continue;
    const domain = normalizeCookieDomain(c.domain);
    const cookiePath = c.path?.trim() || "/";
    const expires = normalizeEpochSeconds(c.expires);
    const entry: StoredCookie = {
      name,
      value,
      domain,
      path: cookiePath,
      secure: c.secure ?? true,
      ...(c.httpOnly !== undefined ? { httpOnly: Boolean(c.httpOnly) } : {}),
      ...(c.sameSite ? { sameSite: c.sameSite } : {}),
      ...(expires !== undefined ? { expires } : {}),
      ...(c.partitioned ? { partitioned: true } : {}),
    };
    if (isCookieExpired(entry, nowSec)) continue;
    const scopeKey = `${entry.name}\0${entry.domain}\0${entry.path}`;
    byScope.set(scopeKey, entry);
  }
  return Array.from(byScope.values());
}

export function domainMatchesHost(cookieDomain: string, requestHost: string): boolean {
  const normCookie = cookieDomain.trim().toLowerCase();
  const normHost = requestHost.trim().toLowerCase();
  if (!normCookie || !normHost) return false;
  if (normCookie.startsWith(".")) {
    const bare = normCookie.slice(1);
    return normHost === bare || normHost.endsWith(`.${bare}`);
  }
  return normHost === normCookie;
}

export function pathMatches(cookiePath: string, requestPath: string): boolean {
  const normCookie = cookiePath || "/";
  const normReq = requestPath || "/";
  if (normReq === normCookie) return true;
  if (normCookie.endsWith("/")) {
    return normReq.startsWith(normCookie);
  }
  return normReq.startsWith(`${normCookie}/`);
}

export function buildCookieHeader(
  cookies: readonly StoredCookie[],
  url: string,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return "";
  }
  const isHttps = parsedUrl.protocol === "https:";
  const host = parsedUrl.hostname.toLowerCase();
  const reqPath = parsedUrl.pathname || "/";

  const matched: StoredCookie[] = [];
  for (const c of cookies) {
    if (!c.name || !c.value) continue;
    if (isCookieExpired(c, nowSec)) continue;
    if (c.secure && !isHttps) continue;
    if (!domainMatchesHost(c.domain, host)) continue;
    if (!pathMatches(c.path || "/", reqPath)) continue;
    matched.push(c);
  }

  matched.sort((a, b) => {
    const pathDiff = (b.path?.length ?? 1) - (a.path?.length ?? 1);
    if (pathDiff !== 0) return pathDiff;
    const aHostOnly = a.domain.startsWith(".") ? 0 : 1;
    const bHostOnly = b.domain.startsWith(".") ? 0 : 1;
    if (bHostOnly !== aHostOnly) return bHostOnly - aHostOnly;
    return b.domain.length - a.domain.length;
  });

  const seen = new Set<string>();
  const pairs: string[] = [];
  for (const c of matched) {
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    pairs.push(`${c.name}=${c.value}`);
  }
  return pairs.join("; ");
}

/** Resolves the active non-expired Bearer JWT from `wbid-sdk-access-token` cookie or `bearerToken`. */
export function getActiveBearerToken(
  input: { cookies: readonly StoredCookie[]; bearerToken?: string } | readonly StoredCookie[],
  nowSec = Math.floor(Date.now() / 1000),
): string | undefined {
  const cookies: readonly StoredCookie[] = "cookies" in input ? input.cookies : input;
  const active = cookies.filter((c) => Boolean(c.value) && !isCookieExpired(c, nowSec));
  const cookieAccess =
    active.find((c) => c.name === "wbid-sdk-access-token" && c.domain === "www.wildberries.ru")?.value ||
    active.find((c) => c.name === "wbid-sdk-access-token")?.value;

  if (cookieAccess) {
    const meta = decodeJwtMeta(cookieAccess, nowSec);
    if (!meta || !meta.expired) return cookieAccess;
  }

  const rawBearer = "bearerToken" in input ? input.bearerToken?.trim() : undefined;
  if (rawBearer) {
    const tok = rawBearer.replace(/^Bearer\s+/i, "").trim();
    const meta = decodeJwtMeta(tok, nowSec);
    if (!meta || !meta.expired) return tok;
  }

  return undefined;
}

export function hasAntibotCookies(cookies: readonly StoredCookie[], nowSec = Math.floor(Date.now() / 1000)): boolean {
  const wbaas = cookies.find((c) => Boolean(c.value) && !isCookieExpired(c, nowSec) && c.name === "x_wbaas_token");
  if (!wbaas) return false;
  const meta = extractWbaasMeta(wbaas.value, nowSec);
  if (meta && meta.expired) return false;
  return true;
}

export function isAuthenticatedSession(
  input: { cookies: readonly StoredCookie[]; bearerToken?: string } | readonly StoredCookie[],
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  const cookies: readonly StoredCookie[] = "cookies" in input ? input.cookies : input;
  const active = cookies.filter((c) => Boolean(c.value) && !isCookieExpired(c, nowSec));

  if (active.some((c) => c.name === "WBTokenV3" || c.name === "WILDAUTHNEW_V3")) {
    return true;
  }

  const bearer = getActiveBearerToken(input, nowSec);
  if (!bearer) return false;
  const jwtMeta = decodeJwtMeta(bearer, nowSec);
  if (jwtMeta) return !jwtMeta.expired;
  return bearer.length >= 20;
}

// ---------------------------------------------------------------------------
// Multi-Browser Cookie & Bundle Parsing (Zero Browser DB Scraping)
// ---------------------------------------------------------------------------

export interface ParsedCookieBundle {
  cookies: StoredCookie[];
  bearerToken?: string;
  sessionId?: string;
  userAgent?: string;
  proxy?: string;
  geo?: StoredGeoMeta;
  routeMapping?: Record<string, string>;
  updatedAt?: string;
}

function unescapeCmdCaret(value: string): string {
  return value.replace(/\^([\\"&|%<>()^])/g, "$1");
}

function extractCurlOrHeadersPayload(text: string): {
  cookieHeader?: string;
  bearerToken?: string;
  userAgent?: string;
  deviceId?: string;
} | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // 1. Copy as cURL (bash or Windows cmd)
  if (/^curl(?:\.exe)?\s+/i.test(trimmed)) {
    const normalized = unescapeCmdCaret(trimmed.replace(/(?:\\|\^)\r?\n\s*/g, " "));
    const cookieParts: string[] = [];
    let userAgent: string | undefined;
    let bearerToken: string | undefined;
    let deviceId: string | undefined;

    const headerFlagRe = /(?:^|\s)(?:-H|--header)\s+(?:'([^']*)'|"((?:\\.|[^"\\])*)")/gi;
    let m: RegExpExecArray | null;
    while ((m = headerFlagRe.exec(normalized)) !== null) {
      const rawVal = (m[1] !== undefined ? m[1] : (m[2] || "").replace(/\\(["\\])/g, "$1")).trim();
      const colon = rawVal.indexOf(":");
      if (colon <= 0) continue;
      const hk = rawVal.slice(0, colon).trim().toLowerCase();
      const hv = rawVal.slice(colon + 1).trim();
      if (hk === "cookie" && hv) cookieParts.push(hv);
      else if (hk === "user-agent" && hv) userAgent = hv;
      else if (hk === "authorization" && /^bearer\s+\S+/i.test(hv)) {
        bearerToken = hv.replace(/^bearer\s+/i, "").trim();
      } else if (hk === "deviceid" && hv) {
        deviceId = hv;
      }
    }

    const cookieFlagRe = /(?:^|\s)(?:-b|--cookie)\s+(?:'([^']*)'|"((?:\\.|[^"\\])*)")/gi;
    while ((m = cookieFlagRe.exec(normalized)) !== null) {
      const hv = (m[1] !== undefined ? m[1] : (m[2] || "").replace(/\\(["\\])/g, "$1")).trim();
      if (hv) cookieParts.push(hv);
    }

    const uaFlagRe = /(?:^|\s)(?:-A|--user-agent)\s+(?:'([^']*)'|"((?:\\.|[^"\\])*)")/gi;
    while ((m = uaFlagRe.exec(normalized)) !== null) {
      const hv = (m[1] !== undefined ? m[1] : (m[2] || "").replace(/\\(["\\])/g, "$1")).trim();
      if (hv) userAgent = hv;
    }

    if (cookieParts.length > 0 || bearerToken || userAgent || deviceId) {
      return {
        ...(cookieParts.length > 0 ? { cookieHeader: cookieParts.join("; ") } : {}),
        ...(bearerToken ? { bearerToken } : {}),
        ...(userAgent ? { userAgent } : {}),
        ...(deviceId ? { deviceId } : {}),
      };
    }
    return null;
  }

  // 2. Multi-line DevTools Request Headers
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length >= 2) {
    let cookieHeader: string | undefined;
    let bearerToken: string | undefined;
    let userAgent: string | undefined;
    let deviceId: string | undefined;
    let otherHeaderCount = 0;

    for (const line of lines) {
      if (/^(?:GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+\S+\s+HTTP\//i.test(line)) {
        otherHeaderCount += 1;
        continue;
      }
      const hm = line.match(/^(:?[A-Za-z0-9-]+)\s*:\s*(.*)$/);
      if (!hm) continue;
      const hk = hm[1].toLowerCase();
      const hv = hm[2].trim();
      if (hk === "cookie" && hv) {
        cookieHeader = cookieHeader ? `${cookieHeader}; ${hv}` : hv;
      } else if (hk === "authorization" && /^bearer\s+\S+/i.test(hv)) {
        bearerToken = hv.replace(/^bearer\s+/i, "").trim();
        otherHeaderCount += 1;
      } else if (hk === "user-agent" && hv) {
        userAgent = hv;
        otherHeaderCount += 1;
      } else if (hk === "deviceid" && hv) {
        deviceId = hv;
        otherHeaderCount += 1;
      } else if (
        hk === "host" ||
        hk === "accept" ||
        hk === "accept-language" ||
        hk === "referer" ||
        hk === "origin" ||
        hk === "x-spa-version" ||
        hk === "x-requested-with" ||
        hk.startsWith("sec-fetch-") ||
        hk.startsWith("sec-ch-") ||
        hk.startsWith(":")
      ) {
        otherHeaderCount += 1;
      }
    }

    if ((cookieHeader || bearerToken) && otherHeaderCount > 0) {
      return {
        ...(cookieHeader ? { cookieHeader } : {}),
        ...(bearerToken ? { bearerToken } : {}),
        ...(userAgent ? { userAgent } : {}),
        ...(deviceId ? { deviceId } : {}),
      };
    }
  }

  return null;
}

function parseRawCookieHeader(raw: string): StoredCookie[] {
  let text = raw.replace(/\r?\n+/g, "; ").trim();
  if (/^cookie\s*:/i.test(text)) {
    text = text.slice(text.indexOf(":") + 1).trim();
  }
  const attrIgnore = new Set([
    "path",
    "domain",
    "expires",
    "max-age",
    "samesite",
    "secure",
    "httponly",
    "priority",
    "partitioned",
  ]);
  const out: StoredCookie[] = [];
  for (const chunk of text.split(";")) {
    const eq = chunk.indexOf("=");
    if (eq <= 0) continue;
    const name = chunk.slice(0, eq).trim();
    const value = chunk.slice(eq + 1).trim();
    if (!name || !value || attrIgnore.has(name.toLowerCase())) continue;
    if (/[\s:]/.test(name)) continue;
    out.push({
      name,
      value,
      domain: defaultDomainForWbCookieName(name),
      path: "/",
      secure: true,
    });
  }
  return dedupeCookies(out);
}

function parseHarBundle(har: Record<string, unknown>): ParsedCookieBundle {
  const log = har.log as Record<string, unknown> | undefined;
  const entries = Array.isArray(log?.entries) ? (log.entries as Array<Record<string, unknown>>) : [];
  const rawCookies: StoredCookie[] = [];
  let bearerToken: string | undefined;
  let userAgent: string | undefined;
  let sessionId: string | undefined;

  for (const entry of entries) {
    const req = entry.request as Record<string, unknown> | undefined;
    const resp = entry.response as Record<string, unknown> | undefined;
    const rawUrl = typeof req?.url === "string" ? req.url : "";
    let hostname = "";
    try {
      hostname = new URL(rawUrl).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (!isWbDomain(hostname)) continue;

    const reqHeaders = Array.isArray(req?.headers) ? (req.headers as Array<{ name?: string; value?: string }>) : [];
    const findHdr = (target: string): string | undefined => {
      const hit = reqHeaders.find((h) => typeof h?.name === "string" && h.name.toLowerCase() === target);
      return typeof hit?.value === "string" && hit.value.trim() ? hit.value.trim() : undefined;
    };

    const ua = findHdr("user-agent");
    if (ua) userAgent = ua;
    const dev = findHdr("deviceid");
    if (dev) sessionId = dev;
    const auth = findHdr("authorization");
    if (auth && /^bearer\s+\S+/i.test(auth)) {
      bearerToken = auth.replace(/^bearer\s+/i, "").trim();
    }

    if (Array.isArray(req?.cookies)) {
      for (const c of req.cookies as Array<Record<string, unknown>>) {
        const name = typeof c?.name === "string" ? c.name.trim() : "";
        const value = typeof c?.value === "string" ? c.value.trim() : "";
        if (!name || !value) continue;
        rawCookies.push({
          name,
          value,
          domain: defaultDomainForWbCookieName(name) === ".wildberries.ru" ? ".wildberries.ru" : hostname,
          path: "/",
          secure: true,
        });
      }
    }

    const cookieHdr = findHdr("cookie");
    if (cookieHdr) {
      for (const c of parseRawCookieHeader(cookieHdr)) {
        rawCookies.push({
          ...c,
          domain: c.domain === ".wildberries.ru" ? ".wildberries.ru" : hostname,
        });
      }
    }

    const status = Number(resp?.status ?? 0);
    if (status >= 200 && status < 300 && Array.isArray(resp?.cookies)) {
      for (const c of resp.cookies as Array<Record<string, unknown>>) {
        const name = typeof c?.name === "string" ? c.name.trim() : "";
        const value = typeof c?.value === "string" ? c.value.trim() : "";
        if (!name || !value) continue;
        const rawDomain = typeof c.domain === "string" && c.domain.trim() ? c.domain.trim().toLowerCase() : undefined;
        const domain = rawDomain ? (rawDomain.startsWith(".") ? rawDomain : `.${rawDomain}`) : hostname;
        if (!isWbDomain(domain)) continue;
        const expMs = typeof c.expires === "string" ? Date.parse(c.expires) : Number.NaN;
        const expires = Number.isFinite(expMs) && expMs > 0 ? Math.floor(expMs / 1000) : undefined;
        rawCookies.push({
          name,
          value,
          domain,
          path: typeof c.path === "string" && c.path.trim() ? c.path.trim() : "/",
          secure: c.secure !== undefined ? Boolean(c.secure) : true,
          ...(c.httpOnly !== undefined ? { httpOnly: Boolean(c.httpOnly) } : {}),
          ...(expires !== undefined ? { expires } : {}),
        });
      }
    }
  }

  const cookies = dedupeCookies(rawCookies);
  const resolvedBearer = bearerToken || getActiveBearerToken(cookies);
  return {
    cookies,
    ...(resolvedBearer ? { bearerToken: resolvedBearer } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
}

function parseJsonObjectInput(input: unknown): ParsedCookieBundle {
  if (Array.isArray(input)) {
    const out: StoredCookie[] = [];
    for (const item of input) {
      if (!item || typeof item !== "object" || !("name" in item) || !("value" in item)) continue;
      const obj = item as Record<string, unknown>;
      const name = String(obj.name ?? "").trim();
      const value = String(obj.value ?? "").trim();
      if (!name || !value) continue;
      const rawDomain =
        typeof obj.domain === "string" && obj.domain.trim()
          ? obj.domain.trim()
          : typeof obj.host === "string" && obj.host.trim()
            ? obj.host.trim()
            : defaultDomainForWbCookieName(name);
      if (!isWbDomain(rawDomain)) continue;
      const expires = normalizeEpochSeconds(obj.expirationDate ?? obj.expiresAt ?? obj.expires ?? obj.expiry);
      out.push({
        name,
        value,
        domain: normalizeCookieDomain(rawDomain),
        path: typeof obj.path === "string" && obj.path.trim() ? obj.path.trim() : "/",
        secure: obj.secure !== undefined ? Boolean(obj.secure) : true,
        ...(obj.httpOnly !== undefined || obj.httponly !== undefined
          ? { httpOnly: Boolean(obj.httpOnly ?? obj.httponly) }
          : {}),
        ...(expires !== undefined ? { expires } : {}),
        ...(obj.partitioned ? { partitioned: true } : {}),
      });
    }
    const cookies = dedupeCookies(out);
    const bearer = getActiveBearerToken(cookies);
    return {
      cookies,
      ...(bearer ? { bearerToken: bearer } : {}),
    };
  }

  if (input && typeof input === "object") {
    const obj = input as Record<string, unknown>;

    if (obj.log && typeof obj.log === "object" && Array.isArray((obj.log as Record<string, unknown>).entries)) {
      return parseHarBundle(obj);
    }

    const rawUa = obj.userAgent ?? obj.user_agent;
    const userAgent = typeof rawUa === "string" && rawUa.trim() ? rawUa.trim() : undefined;
    const rawProxy = obj.proxy ?? obj.proxyUrl ?? obj.proxy_url;
    const proxy = typeof rawProxy === "string" && rawProxy.trim() ? rawProxy.trim() : undefined;
    const rawBearer = obj.bearerToken ?? obj.bearer_token;
    const explicitBearer =
      typeof rawBearer === "string" && rawBearer.trim()
        ? rawBearer
            .trim()
            .replace(/^Bearer\s+/i, "")
            .trim()
        : undefined;
    const rawSid = obj.sessionId ?? obj.session_id ?? obj.deviceId ?? obj.device_id;
    const sessionId = typeof rawSid === "string" && rawSid.trim() ? rawSid.trim() : undefined;
    const rawUpdated = obj.updatedAt ?? obj.updated_at;
    const updatedAt =
      typeof rawUpdated === "string" && rawUpdated.trim() && !Number.isNaN(Date.parse(rawUpdated))
        ? rawUpdated.trim()
        : undefined;
    const geo = sanitizeGeoMeta(obj.geo ?? (obj.dest !== undefined ? { dest: obj.dest } : undefined));
    const routeMapping = sanitizeRouteMapping(obj.routeMapping ?? obj.route_mapping);

    if ("cookies" in obj && (Array.isArray(obj.cookies) || (obj.cookies && typeof obj.cookies === "object"))) {
      const inner = parseJsonObjectInput(obj.cookies);
      const bearerToken = explicitBearer || inner.bearerToken;
      return {
        cookies: inner.cookies,
        ...(bearerToken ? { bearerToken } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(userAgent ? { userAgent } : {}),
        ...(proxy ? { proxy } : {}),
        ...(geo ? { geo } : {}),
        ...(routeMapping ? { routeMapping } : {}),
        ...(updatedAt ? { updatedAt } : {}),
      };
    }

    // Flat key-value cookie dict (`{"x_wbaas_token":"...","wbid-sdk-access-token":"..."}`)
    const metaKeys = new Set([
      "useragent",
      "user_agent",
      "proxy",
      "proxyurl",
      "proxy_url",
      "bearertoken",
      "bearer_token",
      "sessionid",
      "session_id",
      "dest",
      "geo",
      "updatedat",
      "updated_at",
      "importedat",
      "imported_at",
      "browserfamily",
      "browser_family",
    ]);
    const out: StoredCookie[] = [];
    for (const [k, v] of Object.entries(obj)) {
      const name = k.trim();
      if (!name || metaKeys.has(name.toLowerCase()) || v === undefined || v === null || typeof v === "object") {
        continue;
      }
      out.push({
        name,
        value: String(v).trim(),
        domain: defaultDomainForWbCookieName(name),
        path: "/",
        secure: true,
      });
    }
    const cookies = dedupeCookies(out);
    const bearerToken = explicitBearer || getActiveBearerToken(cookies);
    return {
      cookies,
      ...(bearerToken ? { bearerToken } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(userAgent ? { userAgent } : {}),
      ...(proxy ? { proxy } : {}),
      ...(geo ? { geo } : {}),
      ...(routeMapping ? { routeMapping } : {}),
      ...(updatedAt ? { updatedAt } : {}),
    };
  }

  return { cookies: [] };
}

/**
 * Parses Wildberries cookies + optional Bearer token, User-Agent, proxy, deviceid, and geo
 * from ANY standard desktop browser format (strictly isolated to WB domains):
 * 1. Cookie-Editor / EditThisCookie JSON array
 * 2. JSON key-value dict, session bundle (`{ cookies, bearerToken, userAgent, proxy, geo, dest }`), or HAR
 * 3. Netscape `cookies.txt` (7 tab-separated columns, including `#HttpOnly_`)
 * 4. `Copy as cURL` (bash or Windows cmd `^"`) or multi-line DevTools Request Headers
 * 5. Raw HTTP `Cookie:` header or standalone `Bearer <jwt>`
 */
export function parseCookieBundlePayload(rawText: string): ParsedCookieBundle {
  const trimmed = rawText.trim();
  if (!trimmed) return { cookies: [] };

  // 1 & 2. JSON array / object / bundle / HAR
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return parseJsonObjectInput(JSON.parse(trimmed));
    } catch (err) {
      throw new WbError("Failed to parse JSON cookies input. Check that the JSON syntax is valid.", {
        code: "BAD_REQUEST",
        cause: err,
      });
    }
  }

  // 3. Netscape cookies.txt (7 tab-separated columns)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.some((l) => l.includes("\t"))) {
    const out: StoredCookie[] = [];
    for (const line of lines) {
      const isHttpOnlyLine = line.startsWith("#HttpOnly_");
      if (line.startsWith("#") && !isHttpOnlyLine) continue;
      const cleaned = isHttpOnlyLine ? line.slice("#HttpOnly_".length) : line;
      const parts = cleaned.split("\t");
      if (parts.length < 7) continue;
      const [domain, , cpath, secureStr, expStr, name, ...restVal] = parts;
      if (!isWbDomain(domain)) continue;
      const value = restVal.join("\t").trim();
      const expires = normalizeEpochSeconds(expStr);
      out.push({
        name: name.trim(),
        value,
        domain: normalizeCookieDomain(domain),
        path: cpath.trim() || "/",
        secure: secureStr.trim().toUpperCase() === "TRUE",
        ...(isHttpOnlyLine ? { httpOnly: true } : {}),
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    const cookies = dedupeCookies(out);
    const bearer = getActiveBearerToken(cookies);
    return {
      cookies,
      ...(bearer ? { bearerToken: bearer } : {}),
    };
  }

  // 4. Copy as cURL (bash / Windows cmd) or multi-line DevTools Request Headers
  const extracted = extractCurlOrHeadersPayload(trimmed);
  if (extracted) {
    const cookies = extracted.cookieHeader ? parseRawCookieHeader(extracted.cookieHeader) : [];
    const bearerToken = extracted.bearerToken || getActiveBearerToken(cookies);
    return {
      cookies,
      ...(bearerToken ? { bearerToken } : {}),
      ...(extracted.deviceId ? { sessionId: extracted.deviceId } : {}),
      ...(extracted.userAgent ? { userAgent: extracted.userAgent } : {}),
    };
  }

  // 5a. Standalone Authorization: Bearer <jwt> or raw JWT
  const bearerOnly = trimmed
    .replace(/^authorization\s*:\s*/i, "")
    .replace(/^bearer\s+/i, "")
    .trim();
  if (decodeJwtMeta(bearerOnly)?.valid) {
    return { cookies: [], bearerToken: bearerOnly };
  }

  // 5b. Raw HTTP Cookie header
  const cookies = parseRawCookieHeader(trimmed);
  const bearer = getActiveBearerToken(cookies);
  return {
    cookies,
    ...(bearer ? { bearerToken: bearer } : {}),
  };
}

/** Explicitly loads cookies and metadata from a user-selected JSON, HAR, or Netscape `cookies.txt` file. */
export function loadCookiesFromFile(filePath: string): ParsedCookieBundle & {
  fileMtimeMs?: number;
  fileSize?: number;
} {
  const resolved = expandHomePath(filePath);
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new WbError(`Cookie file path is not a regular file: ${resolved}`, { code: "BAD_REQUEST" });
  }
  const maxBytes = path.extname(resolved).toLowerCase() === ".har" ? 25 * 1024 * 1024 : 4 * 1024 * 1024;
  if (stat.size > maxBytes) {
    throw new WbError(`Cookie file exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB safety limit.`, {
      code: "BAD_REQUEST",
    });
  }
  const content = fs.readFileSync(resolved, "utf8").trim();
  if (!content) {
    return { cookies: [], updatedAt: stat.mtime.toISOString(), fileMtimeMs: stat.mtimeMs, fileSize: stat.size };
  }
  const parsed = parseCookieBundlePayload(content);
  return {
    ...parsed,
    updatedAt: parsed.updatedAt || stat.mtime.toISOString(),
    fileMtimeMs: stat.mtimeMs,
    fileSize: stat.size,
  };
}

// ---------------------------------------------------------------------------
// Encrypted Raycast LocalStorage Session & Rotated-Cookie Overlay Persistence
// ---------------------------------------------------------------------------

export function computeSourceFingerprint(
  source: "local_storage" | "preference" | "cookie_file" | "none",
  material: string,
): string {
  return crypto.createHash("sha256").update(`${source}\0${material}`).digest("hex").slice(0, 24);
}

export async function loadCookieOverlay(expectedSourceFp: string): Promise<CookieOverlayRecord | null> {
  if (!expectedSourceFp) return null;
  try {
    const raw = await LocalStorage.getItem<string>(COOKIE_OVERLAY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieOverlayRecord>;
    if (!parsed || typeof parsed.sourceFp !== "string" || !Array.isArray(parsed.cookies)) {
      return null;
    }
    if (parsed.sourceFp !== expectedSourceFp) {
      return null;
    }
    const cookies = dedupeCookies(parsed.cookies);
    if (cookies.length === 0 && !parsed.bearerToken) return null;
    return {
      sourceFp: parsed.sourceFp,
      cookies,
      ...(typeof parsed.bearerToken === "string" && parsed.bearerToken ? { bearerToken: parsed.bearerToken } : {}),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveCookieOverlay(
  sourceFp: string,
  cookies: StoredCookie[],
  bearerToken?: string,
): Promise<void> {
  if (!sourceFp) return;
  const clean = dedupeCookies(cookies);
  if (clean.length === 0 && !bearerToken) return;
  const record: CookieOverlayRecord = {
    sourceFp,
    cookies: clean,
    ...(bearerToken ? { bearerToken } : {}),
    updatedAt: new Date().toISOString(),
  };
  await LocalStorage.setItem(COOKIE_OVERLAY_STORAGE_KEY, JSON.stringify(record));
}

export async function clearCookieOverlay(): Promise<void> {
  try {
    await LocalStorage.removeItem(COOKIE_OVERLAY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export async function loadStoredSession(): Promise<StoredSessionBundle | null> {
  try {
    const raw = await LocalStorage.getItem<string>(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionBundle>;
    if (!parsed || !Array.isArray(parsed.cookies)) return null;
    const cookies = dedupeCookies(parsed.cookies);
    const bearerToken =
      typeof parsed.bearerToken === "string" && parsed.bearerToken.trim() ? parsed.bearerToken.trim() : undefined;
    const sessionId =
      typeof parsed.sessionId === "string" && parsed.sessionId.trim() ? parsed.sessionId.trim() : undefined;
    const ua = typeof parsed.userAgent === "string" && parsed.userAgent.trim() ? parsed.userAgent.trim() : undefined;
    const browserFamily =
      parsed.browserFamily === "chrome" || parsed.browserFamily === "firefox" ? parsed.browserFamily : undefined;
    const proxy = typeof parsed.proxy === "string" && parsed.proxy.trim() ? parsed.proxy.trim() : undefined;
    const geo = sanitizeGeoMeta(parsed.geo);
    const routeMapping = sanitizeRouteMapping(parsed.routeMapping);
    const importedAt =
      typeof parsed.importedAt === "string" && parsed.importedAt.trim() ? parsed.importedAt.trim() : undefined;
    const updatedAt = typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString();
    const account =
      parsed.account && typeof parsed.account === "object" && typeof parsed.account.authenticated === "boolean"
        ? parsed.account
        : undefined;
    return {
      cookies,
      ...(bearerToken ? { bearerToken } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(ua ? { userAgent: ua } : {}),
      ...(browserFamily ? { browserFamily } : {}),
      ...(proxy ? { proxy } : {}),
      ...(geo ? { geo } : {}),
      ...(routeMapping ? { routeMapping } : {}),
      ...(importedAt ? { importedAt } : {}),
      updatedAt,
      ...(account ? { account } : {}),
    };
  } catch {
    return null;
  }
}

export async function saveStoredSession(bundle: StoredSessionBundle): Promise<void> {
  const updatedAt = bundle.updatedAt || new Date().toISOString();
  const cleanCookies = dedupeCookies(bundle.cookies);
  const bearerToken = bundle.bearerToken?.trim() || getActiveBearerToken(cleanCookies);
  const clean: StoredSessionBundle = {
    cookies: cleanCookies,
    ...(bearerToken ? { bearerToken } : {}),
    ...(bundle.sessionId?.trim() ? { sessionId: bundle.sessionId.trim() } : {}),
    ...(bundle.userAgent?.trim() ? { userAgent: bundle.userAgent.trim() } : {}),
    ...(bundle.browserFamily ? { browserFamily: bundle.browserFamily } : {}),
    ...(bundle.proxy?.trim() ? { proxy: bundle.proxy.trim() } : {}),
    ...(bundle.geo ? { geo: bundle.geo } : {}),
    ...(bundle.routeMapping ? { routeMapping: bundle.routeMapping } : {}),
    importedAt: bundle.importedAt || updatedAt,
    updatedAt,
    ...(bundle.account ? { account: bundle.account } : {}),
  };
  await LocalStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(clean));
}

export async function updateStoredAccountMeta(account: StoredAccountMeta): Promise<void> {
  const existing = await loadStoredSession();
  if (!existing) return;
  await saveStoredSession({
    ...existing,
    account,
  });
}

export async function clearStoredSession(): Promise<void> {
  await LocalStorage.removeItem(SESSION_STORAGE_KEY);
  await clearCookieOverlay();
}

/**
 * Resolves active Wildberries cookies/tokens in priority order:
 * 1. Encrypted Raycast `LocalStorage` (saved via Session Manager / Clipboard Import) —
 *    unless a configured `cookieFilePath` was refreshed on disk more recently than `importedAt`
 * 2. Encrypted `sessionCookies` password preference (+ rotated-cookie overlay in encrypted `LocalStorage`)
 * 3. User-selected `cookieFilePath` file preference (+ rotated-cookie overlay in encrypted `LocalStorage`)
 * 4. Guest mode (public CDN cards, reviews, Q&A, seller profiles still work)
 */
export async function resolveActiveCookies(prefs: ExtensionPreferences): Promise<ActiveCookieResolution> {
  const stored = await loadStoredSession();
  const filePath = prefs.cookieFilePath?.trim();

  let cookieFileBase: {
    loaded: ReturnType<typeof loadCookiesFromFile>;
    resolvedPath: string;
    sourceFp: string;
  } | null = null;
  let cookieFileErrorResolution: ActiveCookieResolution | null = null;

  if (filePath) {
    try {
      const resolvedPath = expandHomePath(filePath);
      const loaded = loadCookiesFromFile(filePath);
      const sourceFp = computeSourceFingerprint(
        "cookie_file",
        `${resolvedPath}\0${Math.floor(loaded.fileMtimeMs ?? 0)}:${loaded.fileSize ?? 0}`,
      );
      cookieFileBase = { loaded, resolvedPath, sourceFp };
    } catch (err) {
      cookieFileErrorResolution = {
        cookies: [],
        source: "cookie_file",
        sourceLabel: "Cookie File Preference (Error)",
        sourceFp: computeSourceFingerprint("cookie_file", `${expandHomePath(filePath)}\0err`),
        filePath: expandHomePath(filePath),
        userAgent: prefs.userAgent?.trim() || undefined,
        fileError: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async function finalizeCookieFileResolution(): Promise<ActiveCookieResolution | null> {
    if (cookieFileBase) {
      const { loaded, resolvedPath, sourceFp } = cookieFileBase;
      const hasPayload = loaded.cookies.length > 0 || Boolean(loaded.bearerToken);
      const overlay = hasPayload ? await loadCookieOverlay(sourceFp) : null;
      const mergedCookies = overlay ? dedupeCookies([...loaded.cookies, ...overlay.cookies]) : loaded.cookies;
      const bearerToken = overlay?.bearerToken || loaded.bearerToken || getActiveBearerToken(mergedCookies);
      return {
        cookies: mergedCookies,
        ...(bearerToken ? { bearerToken } : {}),
        ...(loaded.sessionId ? { sessionId: loaded.sessionId } : {}),
        ...(loaded.geo ? { geo: loaded.geo } : {}),
        ...(loaded.routeMapping ? { routeMapping: loaded.routeMapping } : {}),
        source: "cookie_file",
        sourceLabel: overlay ? "Cookie File Preference (+ Rotated Tokens)" : "Cookie File Preference",
        sourceFp,
        ...(overlay ? { hasOverlay: true } : {}),
        filePath: resolvedPath,
        userAgent: prefs.userAgent?.trim() || loaded.userAgent,
        ...(loaded.proxy ? { proxy: loaded.proxy } : {}),
        updatedAt: overlay?.updatedAt || loaded.updatedAt,
        ...(loaded.fileMtimeMs !== undefined ? { fileMtimeMs: loaded.fileMtimeMs } : {}),
      };
    }
    return cookieFileErrorResolution;
  }

  if (stored && (stored.cookies.length > 0 || Boolean(stored.bearerToken))) {
    const storedImportedMs = Date.parse(stored.importedAt || stored.updatedAt);
    const fileHasPayload = Boolean(
      cookieFileBase && (cookieFileBase.loaded.cookies.length > 0 || Boolean(cookieFileBase.loaded.bearerToken)),
    );
    const fileIsNewer =
      fileHasPayload &&
      cookieFileBase?.loaded.fileMtimeMs !== undefined &&
      Number.isFinite(storedImportedMs) &&
      cookieFileBase.loaded.fileMtimeMs > storedImportedMs;

    if (fileIsNewer) {
      const fileRes = await finalizeCookieFileResolution();
      if (fileRes) return fileRes;
    }

    const importedStamp = stored.importedAt || stored.updatedAt;
    const bearerToken = stored.bearerToken || getActiveBearerToken(stored.cookies);
    const sourceFp = computeSourceFingerprint(
      "local_storage",
      `${importedStamp}\0${stored.userAgent ?? ""}\0${stored.proxy ?? ""}\0${stored.cookies.length}\0${Boolean(bearerToken)}`,
    );
    return {
      cookies: stored.cookies,
      ...(bearerToken ? { bearerToken } : {}),
      ...(stored.sessionId ? { sessionId: stored.sessionId } : {}),
      ...(stored.geo ? { geo: stored.geo } : {}),
      ...(stored.routeMapping ? { routeMapping: stored.routeMapping } : {}),
      source: "local_storage",
      sourceLabel: "Encrypted LocalStorage (Session Manager)",
      sourceFp,
      userAgent: prefs.userAgent?.trim() || stored.userAgent,
      ...(stored.proxy ? { proxy: stored.proxy } : {}),
      importedAt: importedStamp,
      updatedAt: stored.updatedAt,
      account: stored.account,
    };
  }

  const prefRaw = prefs.sessionCookies?.trim();
  if (prefRaw) {
    try {
      const parsedBundle = parseCookieBundlePayload(prefRaw);
      if (parsedBundle.cookies.length > 0 || Boolean(parsedBundle.bearerToken)) {
        const sourceFp = computeSourceFingerprint("preference", prefRaw);
        const overlay = await loadCookieOverlay(sourceFp);
        const mergedCookies = overlay
          ? dedupeCookies([...parsedBundle.cookies, ...overlay.cookies])
          : parsedBundle.cookies;
        const bearerToken = overlay?.bearerToken || parsedBundle.bearerToken || getActiveBearerToken(mergedCookies);
        return {
          cookies: mergedCookies,
          ...(bearerToken ? { bearerToken } : {}),
          ...(parsedBundle.sessionId ? { sessionId: parsedBundle.sessionId } : {}),
          ...(parsedBundle.geo ? { geo: parsedBundle.geo } : {}),
          ...(parsedBundle.routeMapping ? { routeMapping: parsedBundle.routeMapping } : {}),
          source: "preference",
          sourceLabel: overlay ? "Extension Preference (+ Rotated Tokens)" : "Extension Preference (Encrypted)",
          sourceFp,
          ...(overlay ? { hasOverlay: true } : {}),
          userAgent: prefs.userAgent?.trim() || parsedBundle.userAgent || undefined,
          ...(parsedBundle.proxy ? { proxy: parsedBundle.proxy } : {}),
          ...(overlay?.updatedAt ? { updatedAt: overlay.updatedAt } : {}),
        };
      }
    } catch (err) {
      return {
        cookies: [],
        source: "preference",
        sourceLabel: "Extension Preference (Invalid Format)",
        sourceFp: computeSourceFingerprint("preference", `err:${prefRaw.length}`),
        userAgent: prefs.userAgent?.trim() || undefined,
        fileError: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const fallbackCookieFile = await finalizeCookieFileResolution();
  if (fallbackCookieFile) {
    return fallbackCookieFile;
  }

  return {
    cookies: [],
    source: "none",
    sourceLabel: "None (Guest Mode)",
    sourceFp: computeSourceFingerprint("none", `${prefs.userAgent?.trim() || ""}\0${prefs.geoDest?.trim() || ""}`),
    userAgent: prefs.userAgent?.trim() || undefined,
    account: stored?.account,
  };
}

/** Summarizes session cookies/JWT/WBAAS safely without ever exposing raw values. */
export function summarizeCookies(
  resolution: ActiveCookieResolution,
  activeCookies?: StoredCookie[],
  activeBearer?: string,
): CookieSummary {
  const cookies = dedupeCookies(activeCookies ?? resolution.cookies);
  const bearer = activeBearer ?? resolution.bearerToken;
  const nowSec = Math.floor(Date.now() / 1000);
  const cookieNames = Array.from(new Set(cookies.map((c) => c.name))).sort();
  const domains = Array.from(new Set(cookies.map((c) => c.domain))).sort();

  const rawWbaas = cookies.find((c) => c.name === "x_wbaas_token")?.value;
  const wbaasMeta = rawWbaas ? (extractWbaasMeta(rawWbaas, nowSec) ?? undefined) : undefined;
  const effectiveBearer = getActiveBearerToken({ cookies, bearerToken: bearer }, nowSec);
  const rawAccessCookie = cookies.find((c) => c.name === "wbid-sdk-access-token")?.value || bearer;
  const jwtMeta = rawAccessCookie ? (decodeJwtMeta(rawAccessCookie, nowSec) ?? undefined) : undefined;

  let earliestExpiry: number | undefined;
  if (jwtMeta?.expUnix && jwtMeta.expUnix > nowSec) {
    earliestExpiry = jwtMeta.expUnix;
  }
  for (const c of cookies) {
    if (!CORE_AUTH_COOKIE_NAMES.has(c.name)) continue;
    if (typeof c.expires === "number" && c.expires > nowSec) {
      if (earliestExpiry === undefined || c.expires < earliestExpiry) {
        earliestExpiry = c.expires;
      }
    }
  }

  return {
    hasCookies: cookies.length > 0 || Boolean(bearer),
    authenticated: isAuthenticatedSession({ cookies, bearerToken: bearer }, nowSec),
    hasBearerToken: Boolean(effectiveBearer),
    hasAntibotCookies: hasAntibotCookies(cookies, nowSec),
    wbaasExpired: Boolean(wbaasMeta?.expired),
    ...(wbaasMeta ? { wbaasMeta } : {}),
    ...(jwtMeta ? { jwtMeta } : {}),
    cookieCount: cookies.length,
    cookieNames,
    domains,
    source: resolution.source,
    sourceLabel: resolution.sourceLabel,
    ...(resolution.filePath ? { filePath: resolution.filePath } : {}),
    ...(resolution.fileError ? { fileError: resolution.fileError } : {}),
    ...(resolution.updatedAt ? { updatedAt: resolution.updatedAt } : {}),
    ...(earliestExpiry !== undefined ? { earliestAuthExpiry: new Date(earliestExpiry * 1000).toISOString() } : {}),
    ...(resolution.account ? { account: resolution.account } : {}),
  };
}

/**
 * Computes a one-way SHA-256 fingerprint of active preferences + session cookies
 * for React hook invalidation (never written to plaintext Cache).
 */
export function computeAuthFingerprint(prefs: ExtensionPreferences, resolution: ActiveCookieResolution): string {
  const h = crypto.createHash("sha256");
  h.update(String(prefs.transportMode || "auto"));
  h.update("|");
  h.update(String(prefs.tlsBrowser || "firefox"));
  h.update("|");
  h.update(String(prefs.tlsModulePath || ""));
  h.update("|");
  h.update(String(prefs.curlImpersonatePath || ""));
  h.update("|");
  h.update(String(prefs.proxyUrl || resolution.proxy || ""));
  h.update("|");
  h.update(String(resolution.userAgent || ""));
  h.update("|");
  h.update(String(prefs.geoDest || resolution.geo?.dest || ""));
  h.update("|");
  h.update(resolution.source);
  h.update("|");
  h.update(resolution.bearerToken || "");
  for (const c of resolution.cookies) {
    h.update("|");
    h.update(`${c.domain}:${c.path}:${c.name}=${c.value}`);
  }
  return h.digest("hex").slice(0, 16);
}

// ---------------------------------------------------------------------------
// Domain- and Path-Aware Sticky Cookie Jar (RFC 6265 exact host vs domain)
// ---------------------------------------------------------------------------

export interface AbsorbCookiesResult {
  names: string[];
  mutated: boolean;
  authRotated: boolean;
}

function defaultCookiePath(requestPath: string): string {
  if (!requestPath || !requestPath.startsWith("/") || requestPath === "/") return "/";
  const lastSlash = requestPath.lastIndexOf("/");
  if (lastSlash <= 0) return "/";
  return requestPath.slice(0, lastSlash);
}

export function parseSetCookieHeader(
  rawHeader: string,
  requestUrl: URL,
  nowSec = Math.floor(Date.now() / 1000),
): { cookie: StoredCookie; expired: boolean } | null {
  const trimmed = rawHeader.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(";");
  const nameVal = parts[0]?.trim();
  if (!nameVal) return null;
  const eqIdx = nameVal.indexOf("=");
  if (eqIdx < 1) return null;

  const name = nameVal.slice(0, eqIdx).trim();
  const value = nameVal.slice(eqIdx + 1).trim();
  if (!name) return null;

  const reqHost = requestUrl.hostname.toLowerCase();
  let domain = reqHost;
  let cookiePath = defaultCookiePath(requestUrl.pathname);
  let expires: number | undefined;
  let hasMaxAge = false;
  let expired = false;
  let httpOnly: boolean | undefined;
  let secure: boolean | undefined;
  let sameSite: string | undefined;
  let partitioned: boolean | undefined;

  for (let i = 1; i < parts.length; i++) {
    const attr = parts[i].trim();
    if (!attr) continue;
    const sep = attr.indexOf("=");
    const attrKey = (sep === -1 ? attr : attr.slice(0, sep)).trim().toLowerCase();
    const attrVal = sep === -1 ? "" : attr.slice(sep + 1).trim();

    switch (attrKey) {
      case "domain": {
        if (!attrVal) break;
        const bare = attrVal.replace(/^\.+/, "").toLowerCase();
        if (!bare) break;
        if (reqHost === bare || reqHost.endsWith(`.${bare}`)) {
          domain = `.${bare}`;
        } else {
          return null;
        }
        break;
      }
      case "path":
        if (attrVal.startsWith("/")) cookiePath = attrVal;
        break;
      case "max-age":
        if (/^-?\d+$/.test(attrVal)) {
          hasMaxAge = true;
          const sec = Number.parseInt(attrVal, 10);
          if (sec <= 0) {
            expired = true;
            expires = 1;
          } else {
            expired = false;
            expires = nowSec + sec;
          }
        }
        break;
      case "expires":
        if (!hasMaxAge && attrVal) {
          const parsedMs = Date.parse(attrVal);
          if (Number.isFinite(parsedMs)) {
            const parsedSec = Math.floor(parsedMs / 1000);
            if (parsedSec <= nowSec) {
              expired = true;
              expires = 1;
            } else {
              expires = parsedSec;
            }
          }
        }
        break;
      case "httponly":
        httpOnly = true;
        break;
      case "secure":
        secure = true;
        break;
      case "samesite":
        if (attrVal) sameSite = attrVal;
        break;
      case "partitioned":
        partitioned = true;
        break;
      default:
        break;
    }
  }

  if (!isWbDomain(domain)) return null;

  return {
    cookie: {
      name,
      value,
      domain,
      path: cookiePath,
      ...(expires !== undefined ? { expires } : {}),
      ...(httpOnly !== undefined ? { httpOnly } : {}),
      ...(secure !== undefined ? { secure } : {}),
      ...(sameSite !== undefined ? { sameSite } : {}),
      ...(partitioned !== undefined ? { partitioned } : {}),
    },
    expired,
  };
}

export class StickyCookieJar {
  private readonly store = new Map<string, StoredCookie>();

  constructor(initialCookies: StoredCookie[] = []) {
    this.replaceAll(initialCookies);
  }

  private scopeKey(name: string, domain: string, cookiePath: string): string {
    return `${name}\0${normalizeCookieDomain(domain)}\0${cookiePath || "/"}`;
  }

  replaceAll(cookies: StoredCookie[]): void {
    this.store.clear();
    for (const c of dedupeCookies(cookies)) {
      this.store.set(this.scopeKey(c.name, c.domain, c.path), { ...c });
    }
  }

  toArray(): StoredCookie[] {
    const nowSec = Math.floor(Date.now() / 1000);
    const out: StoredCookie[] = [];
    for (const [k, c] of this.store.entries()) {
      if (isCookieExpired(c, nowSec)) {
        this.store.delete(k);
        continue;
      }
      out.push({ ...c });
    }
    return out;
  }

  get(name: string, domainHint?: string): string | undefined {
    const nowSec = Math.floor(Date.now() / 1000);
    const candidates: StoredCookie[] = [];
    for (const [k, c] of this.store.entries()) {
      if (isCookieExpired(c, nowSec)) {
        this.store.delete(k);
        continue;
      }
      if (c.name !== name) continue;
      if (domainHint) {
        const bare = domainHint.trim().replace(/^\.+/, "").toLowerCase();
        if (!domainMatchesHost(c.domain, bare)) continue;
      }
      candidates.push(c);
    }
    if (candidates.length === 0) return undefined;
    candidates.sort((a, b) => {
      const aHost = a.domain.startsWith(".") ? 0 : 1;
      const bHost = b.domain.startsWith(".") ? 0 : 1;
      if (bHost !== aHost) return bHost - aHost;
      return (b.expires ?? 0) - (a.expires ?? 0);
    });
    return candidates[0].value;
  }

  getCookieString(urlStr: string): string {
    return buildCookieHeader(this.toArray(), urlStr);
  }

  absorbResponseCookies(rawSetCookies: string[], urlStr: string, status: number): AbsorbCookiesResult {
    if (!rawSetCookies?.length) return { names: [], mutated: false, authRotated: false };
    if (REJECTED_SET_COOKIE_STATUSES.has(status) || status < 200 || status >= 400) {
      return { names: [], mutated: false, authRotated: false };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(urlStr);
    } catch {
      return { names: [], mutated: false, authRotated: false };
    }

    const is2xx = status >= 200 && status < 300;
    const nowSec = Math.floor(Date.now() / 1000);
    const names: string[] = [];
    let mutated = false;
    let authRotated = false;

    for (const rawHeader of rawSetCookies) {
      const parsed = parseSetCookieHeader(rawHeader, parsedUrl, nowSec);
      if (!parsed) continue;
      const { cookie, expired } = parsed;
      names.push(cookie.name);

      const isAuth = AUTH_ROTATION_COOKIE_NAMES.has(cookie.name);
      const isAntibot = ANTIBOT_COOKIE_NAMES.has(cookie.name);

      if (!is2xx && (isAuth || isAntibot) && (expired || !cookie.value)) {
        continue;
      }
      if (expired && isAuth) {
        // Protect core auth tokens from transient wipes
        continue;
      }

      const key = this.scopeKey(cookie.name, cookie.domain, cookie.path);
      const prev = this.store.get(key);

      if (expired) {
        if (prev) {
          this.store.delete(key);
          mutated = true;
        }
        continue;
      }

      if (!cookie.value && prev?.value && (isAuth || isAntibot)) {
        continue;
      }

      const valueChanged = !prev || prev.value !== cookie.value;
      const metaChanged =
        !prev ||
        prev.expires !== cookie.expires ||
        prev.secure !== cookie.secure ||
        prev.httpOnly !== cookie.httpOnly ||
        prev.sameSite !== cookie.sameSite;

      if (valueChanged || metaChanged) {
        this.store.set(key, cookie);
        mutated = true;
        if (isAuth && is2xx && valueChanged) {
          authRotated = true;
        }
      }
    }

    return { names, mutated, authRotated };
  }
}
