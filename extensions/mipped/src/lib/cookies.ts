import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorage } from "@raycast/api";
import { MippedError } from "./errors";
import type {
  CookieEntry,
  CookieSourceKind,
  ExtensionPreferences,
  ResolvedSessionConfig,
  StoredAccountMeta,
  StoredSessionBundle,
} from "./types";
import { isMippedHost, parseProxyUrl } from "./urls";

export const ENCRYPTED_SESSION_STORAGE_KEY = "mipped.session.bundle.v1";
export const ENCRYPTED_ROTATED_OVERLAY_KEY = "mipped.rotated.overlay.v1";

/** Core XenForo auth cookies protected from accidental empty overwrites. */
export const CORE_AUTH_COOKIE_NAMES: ReadonlySet<string> = new Set(["xf_user", "xf_tfa_trust"]);

const COOKIE_ATTR_NAMES = new Set([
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

interface RotatedCookieOverlayPayload {
  sourceFp: string;
  cookies: CookieEntry[];
  updatedAt: string;
}

export interface ParsedCookieBundle {
  cookies: CookieEntry[];
  userAgent?: string;
  proxyUrl?: string;
  account?: StoredAccountMeta;
}

const sessionListeners = new Set<() => void>();
let sessionVersion = 0;

export function getSessionVersion(): number {
  return sessionVersion;
}

export function subscribeSessionChanges(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function notifySessionChanged(): void {
  sessionVersion += 1;
  for (const listener of sessionListeners) {
    listener();
  }
}

export function getDefaultUserAgent(): string {
  if (process.platform === "darwin") {
    return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";
  }
  return "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";
}

export function isMippedCookieDomain(domain?: string | null): boolean {
  if (!domain) return true;
  const cleaned = domain.trim().replace(/^\.+/, "").toLowerCase();
  if (!cleaned) return true;
  return isMippedHost(cleaned);
}

export function normalizeCookieDomain(domain?: string | null): string {
  if (!domain) return ".mipped.com";
  const cleaned = domain.trim().toLowerCase();
  if (!cleaned) return ".mipped.com";
  if (cleaned === "mipped.com") return ".mipped.com";
  return cleaned;
}

export function normalizeExpirySeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  if (num > 1e14) return Math.floor(num / 1e6);
  if (num > 1e11) return Math.floor(num / 1e3);
  return Math.floor(num);
}

export function isCookieExpired(cookie: CookieEntry, nowSec = Math.floor(Date.now() / 1000)): boolean {
  return typeof cookie.expires === "number" && cookie.expires > 0 && cookie.expires <= nowSec;
}

export function hasCoreAuthCookies(cookies: CookieEntry[]): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  const active = cookies.filter((c) => c.value && !isCookieExpired(c, nowSec));
  const names = new Set(active.map((c) => c.name));
  return names.has("xf_user") || names.has("xf_session");
}

export function hasCfClearance(cookies: CookieEntry[]): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  return cookies.some((c) => c.name === "cf_clearance" && Boolean(c.value?.trim()) && !isCookieExpired(c, nowSec));
}

export function dedupeCookies(list: CookieEntry[]): CookieEntry[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const byName = new Map<string, CookieEntry>();
  for (const c of list) {
    const name = c.name?.trim();
    const value = typeof c.value === "string" ? c.value.trim() : "";
    if (!name || !value) continue;
    if (/[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) continue;
    if (!isMippedCookieDomain(c.domain)) continue;
    const expires = normalizeExpirySeconds(c.expires);
    const entry: CookieEntry = {
      name,
      value,
      domain: normalizeCookieDomain(c.domain),
      path: c.path?.trim() || "/",
      secure: c.secure ?? true,
      ...(c.httpOnly !== undefined ? { httpOnly: Boolean(c.httpOnly) } : {}),
      ...(expires !== undefined ? { expires } : {}),
    };
    if (isCookieExpired(entry, nowSec)) continue;
    byName.set(name, entry);
  }
  return Array.from(byName.values());
}

function sanitizeSingleLineMeta(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return undefined;
  return trimmed;
}

function validateStoredAccountMeta(raw: unknown): StoredAccountMeta | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const username = typeof obj.username === "string" ? obj.username.trim() : "";
  if (!username) return undefined;
  const userId =
    typeof obj.user_id === "number" && Number.isSafeInteger(obj.user_id) && obj.user_id > 0 ? obj.user_id : undefined;
  const verifiedAt =
    typeof obj.verified_at === "string" && obj.verified_at.trim() ? obj.verified_at.trim() : new Date().toISOString();
  return {
    username,
    ...(userId !== undefined ? { user_id: userId } : {}),
    verified_at: verifiedAt,
  };
}

export function expandHomePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export function computeCookieSourceFingerprint(
  kind: "cookie-file" | "preference" | "local-storage",
  material: string,
): string {
  return crypto.createHash("sha256").update(`${kind}\0${material}`).digest("hex").slice(0, 32);
}

function normalizeCurlCommand(text: string): string {
  // Handle Windows DevTools "Copy as cURL (cmd)" caret escaping (^", ^&, ^%, ^^, ^\r\n)
  if (!text.includes("^")) return text;
  return text
    .replace(/\^\r?\n/g, " ")
    .replace(/\^"/g, '"')
    .replace(/\^&/g, "&")
    .replace(/\^%/g, "%")
    .replace(/\^\^/g, "^");
}

function extractFromCurl(text: string): { cookieHeader: string; userAgent?: string } | null {
  const normalized = normalizeCurlCommand(text).replace(/\\\r?\n/g, " ");
  if (!/^\s*curl(?:\.exe)?\s+/i.test(normalized)) return null;

  const cookieParts: string[] = [];

  const cookieFlagRe = /(?:^|\s)(?:-b|--cookie)\s+(?:'([^']+)'|"([^"]+)")/g;
  let match: RegExpExecArray | null;
  while ((match = cookieFlagRe.exec(normalized)) !== null) {
    const val = (match[1] ?? match[2] ?? "").trim();
    if (val) cookieParts.push(val);
  }

  const headerCookieRe = /(?:^|\s)(?:-H|--header)\s+(?:'cookie\s*:\s*([^']+)'|"cookie\s*:\s*([^"]+)")/gi;
  while ((match = headerCookieRe.exec(normalized)) !== null) {
    const val = (match[1] ?? match[2] ?? "").trim();
    if (val) cookieParts.push(val);
  }

  let userAgent: string | undefined;
  const uaFlagRe = /(?:^|\s)(?:-A|--user-agent)\s+(?:'([^']+)'|"([^"]+)")/i;
  const uaHeaderRe = /(?:^|\s)(?:-H|--header)\s+(?:'user-agent\s*:\s*([^']+)'|"user-agent\s*:\s*([^"]+)")/i;
  const uaMatch = uaFlagRe.exec(normalized) || uaHeaderRe.exec(normalized);
  if (uaMatch) {
    userAgent = sanitizeSingleLineMeta(uaMatch[1] ?? uaMatch[2]);
  }

  if (cookieParts.length === 0) return null;
  return {
    cookieHeader: cookieParts.join("; "),
    ...(userAgent ? { userAgent } : {}),
  };
}

/**
 * Builds cookie entries directly from `xf_user`, `xf_session`, and optional `cf_clearance`.
 */
export function buildDirectCookieEntries(input: {
  xfUser?: string;
  xfSession?: string;
  cfClearance?: string;
}): CookieEntry[] {
  const xfUser = input.xfUser?.trim() || "";
  const xfSession = input.xfSession?.trim() || "";
  const cfClearance = input.cfClearance?.trim() || "";

  for (const [label, val] of [
    ["xf_user", xfUser],
    ["xf_session", xfSession],
    ["cf_clearance", cfClearance],
  ] as const) {
    if (val && /[\s;\r\n\0]/.test(val)) {
      throw new MippedError(`${label} cannot contain spaces or semicolons.`, { code: "INVALID_COOKIES" });
    }
  }

  const list: CookieEntry[] = [];
  if (xfUser) list.push({ name: "xf_user", value: xfUser, domain: ".mipped.com", path: "/", secure: true });
  if (xfSession) list.push({ name: "xf_session", value: xfSession, domain: ".mipped.com", path: "/", secure: true });
  if (cfClearance) {
    list.push({ name: "cf_clearance", value: cfClearance, domain: ".mipped.com", path: "/", secure: true });
  }
  return dedupeCookies(list);
}

/**
 * Parses Mipped cookies from any standard cross-browser format (never reads local files from text):
 * 1. Cookie-Editor / EditThisCookie JSON array
 * 2. JSON key-value object (`{ xf_user, xf_session }`) or `{ cookies: [...] }` bundle
 * 3. Netscape `cookies.txt` (7 tab-separated columns, including `#HttpOnly_`, domain-filtered)
 * 4. Browser DevTools `Copy as cURL` (bash and Windows cmd `^"` escaping)
 * 5. Browser DevTools Request Headers paste (multi-line `Cookie:` + optional `User-Agent:`)
 * 6. Raw HTTP `Cookie:` header string (`xf_user=...; xf_session=...`)
 */
export function parseCookiesAny(input: unknown): CookieEntry[] {
  if (Array.isArray(input)) {
    const out: CookieEntry[] = [];
    for (const item of input) {
      if (!item || typeof item !== "object" || !("name" in item) || !("value" in item)) continue;
      const obj = item as Record<string, unknown>;
      const rawDomain =
        typeof obj.domain === "string" ? obj.domain : typeof obj.host === "string" ? obj.host : ".mipped.com";
      if (!isMippedCookieDomain(rawDomain)) continue;
      const expires = normalizeExpirySeconds(obj.expirationDate ?? obj.expires ?? obj.expiry);
      out.push({
        name: String(obj.name).trim(),
        value: String(obj.value ?? "").trim(),
        domain: normalizeCookieDomain(rawDomain),
        path: typeof obj.path === "string" && obj.path.trim() ? obj.path.trim() : "/",
        secure: obj.secure !== undefined ? Boolean(obj.secure) : true,
        ...(obj.httpOnly !== undefined || obj.httponly !== undefined
          ? { httpOnly: Boolean(obj.httpOnly ?? obj.httponly) }
          : {}),
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    return dedupeCookies(out);
  }

  if (input && typeof input === "object") {
    const obj = input as Record<string, unknown>;
    if ("cookies" in obj && (Array.isArray(obj.cookies) || (obj.cookies && typeof obj.cookies === "object"))) {
      return parseCookiesAny(obj.cookies);
    }
    const metaKeys = new Set([
      "user_agent",
      "userAgent",
      "proxy",
      "proxy_url",
      "proxyUrl",
      "account",
      "updated_at",
      "updatedAt",
    ]);
    const out: CookieEntry[] = [];
    for (const [k, v] of Object.entries(obj)) {
      const name = k.trim();
      if (!name || COOKIE_ATTR_NAMES.has(name.toLowerCase()) || metaKeys.has(name)) continue;
      if (v === undefined || v === null || typeof v === "object") continue;
      out.push({
        name,
        value: String(v).trim(),
        domain: ".mipped.com",
        path: "/",
        secure: true,
      });
    }
    return dedupeCookies(out);
  }

  if (typeof input !== "string") {
    throw new MippedError(`Unsupported cookie input type: ${typeof input}`, { code: "INVALID_COOKIES" });
  }

  let text = input.trim();
  if (!text) return [];

  // 1 & 2. JSON array / object / bundle
  if (text.startsWith("{") || text.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new MippedError(`Invalid JSON cookie payload: ${(err as Error).message}`, {
        code: "INVALID_COOKIES",
        cause: err,
      });
    }
    return parseCookiesAny(parsed);
  }

  // 3. Browser DevTools "Copy as cURL" (bash or Windows cmd)
  const curlExtracted = extractFromCurl(text);
  if (curlExtracted) {
    text = curlExtracted.cookieHeader;
  }

  // 4. Netscape cookies.txt (must NOT fall through to Cookie header parser)
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const looksNetscape =
    lines.some((l) => /^#\s*Netscape HTTP Cookie File/i.test(l)) ||
    lines.some((l) => !l.startsWith("#") && l.split("\t").length >= 7) ||
    lines.some((l) => l.startsWith("#HttpOnly_") && l.split("\t").length >= 7);

  if (looksNetscape) {
    const out: CookieEntry[] = [];
    for (const line of lines) {
      const isHttpOnlyLine = line.startsWith("#HttpOnly_");
      if (line.startsWith("#") && !isHttpOnlyLine) continue;
      const cleaned = isHttpOnlyLine ? line.slice("#HttpOnly_".length) : line;
      const parts = cleaned.split("\t");
      if (parts.length < 7) continue;
      const [domain, , cpath, secureStr, expStr, name, ...restVal] = parts;
      if (!isMippedCookieDomain(domain)) continue;
      const value = restVal.join("\t").trim();
      const expires = normalizeExpirySeconds(expStr);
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
    return dedupeCookies(out);
  }

  // 5 & 6. DevTools Request Headers paste or raw HTTP Cookie header
  const explicitCookieLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^cookie\s*:\s*(.*)$/i);
    if (m) {
      const rest = m[1].trim();
      if (rest) {
        explicitCookieLines.push(rest);
      } else if (i + 1 < lines.length && lines[i + 1].includes("=") && !/^[a-z0-9-]+\s*:/i.test(lines[i + 1])) {
        explicitCookieLines.push(lines[i + 1]);
      }
    }
  }

  // If multi-line DevTools headers were pasted without a `Cookie:` line, ignore `Header: value` lines
  const cookieLines =
    explicitCookieLines.length > 0
      ? explicitCookieLines
      : lines.filter(
          (line) => !/^(?:GET|POST|PUT|DELETE|HEAD|OPTIONS)\s+/i.test(line) && !/^[a-z0-9-]+\s*:/i.test(line),
        );

  const normalizedHeader = cookieLines.join("; ");
  const out: CookieEntry[] = [];
  for (const chunk of normalizedHeader.split(";")) {
    const eq = chunk.indexOf("=");
    if (eq <= 0) continue;
    const name = chunk.slice(0, eq).trim();
    const value = chunk.slice(eq + 1).trim();
    if (!name || !value || COOKIE_ATTR_NAMES.has(name.toLowerCase())) continue;
    out.push({
      name,
      value,
      domain: ".mipped.com",
      path: "/",
      secure: true,
    });
  }
  return dedupeCookies(out);
}

/**
 * Extracts optional `user_agent`/`userAgent`, `proxy`/`proxy_url`/`proxyUrl`, and `account`
 * from JSON bundles, Copy as cURL snippets, or DevTools Request Headers pastes.
 */
export function parseCookieBundleInput(input: unknown): ParsedCookieBundle {
  const cookies = parseCookiesAny(input);

  if (input && typeof input === "object" && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>;
    const userAgent = sanitizeSingleLineMeta(obj.user_agent ?? obj.userAgent);
    const proxyUrl = sanitizeSingleLineMeta(obj.proxy ?? obj.proxy_url ?? obj.proxyUrl);
    const account = validateStoredAccountMeta(obj.account);
    return {
      cookies,
      ...(userAgent ? { userAgent } : {}),
      ...(proxyUrl ? { proxyUrl } : {}),
      ...(account ? { account } : {}),
    };
  }

  if (typeof input !== "string") {
    return { cookies };
  }

  const trimmed = input.trim();
  if (!trimmed) return { cookies };

  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as unknown;
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        const rec = obj as Record<string, unknown>;
        const userAgent = sanitizeSingleLineMeta(rec.user_agent ?? rec.userAgent);
        const proxyUrl = sanitizeSingleLineMeta(rec.proxy ?? rec.proxy_url ?? rec.proxyUrl);
        const account = validateStoredAccountMeta(rec.account);
        return {
          cookies,
          ...(userAgent ? { userAgent } : {}),
          ...(proxyUrl ? { proxyUrl } : {}),
          ...(account ? { account } : {}),
        };
      }
    } catch {
      // Already validated by parseCookiesAny.
    }
  }

  const curlExtracted = extractFromCurl(trimmed);
  if (curlExtracted?.userAgent) {
    return { cookies, userAgent: curlExtracted.userAgent };
  }

  // Extract User-Agent from DevTools Request Headers paste if present
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim());
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^user-agent\s*:\s*(.*)$/i);
    if (m) {
      const rest = sanitizeSingleLineMeta(m[1]);
      if (rest) return { cookies, userAgent: rest };
      if (i + 1 < lines.length) {
        const nextLine = sanitizeSingleLineMeta(lines[i + 1]);
        if (nextLine && !/^[a-z0-9-]+\s*:/i.test(nextLine)) {
          return { cookies, userAgent: nextLine };
        }
      }
    }
  }

  return { cookies };
}

// ---------------------------------------------------------------------------
// Encrypted LocalStorage persistence (NEVER plaintext Cache!)
// ---------------------------------------------------------------------------

export async function loadLocalStorageSession(): Promise<StoredSessionBundle | null> {
  try {
    const raw = await LocalStorage.getItem<string>(ENCRYPTED_SESSION_STORAGE_KEY);
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.cookies)) return null;
    const cookies = dedupeCookies(
      parsed.cookies.filter(
        (c): c is CookieEntry => Boolean(c) && typeof c === "object" && typeof (c as CookieEntry).name === "string",
      ),
    );
    if (cookies.length === 0) return null;
    const userAgent = sanitizeSingleLineMeta(parsed.userAgent ?? parsed.user_agent);
    const proxyUrl = sanitizeSingleLineMeta(parsed.proxyUrl ?? parsed.proxy_url ?? parsed.proxy);
    const account = validateStoredAccountMeta(parsed.account);
    const importedAt =
      typeof parsed.importedAt === "string" && parsed.importedAt.trim()
        ? parsed.importedAt.trim()
        : typeof parsed.updatedAt === "string" && parsed.updatedAt.trim()
          ? parsed.updatedAt.trim()
          : new Date().toISOString();
    return {
      cookies,
      ...(userAgent ? { userAgent } : {}),
      ...(proxyUrl ? { proxyUrl } : {}),
      ...(account ? { account } : {}),
      importedAt,
    };
  } catch {
    return null;
  }
}

export async function saveLocalStorageSession(payload: {
  cookies: CookieEntry[];
  userAgent?: string;
  proxyUrl?: string;
  account?: StoredAccountMeta;
}): Promise<StoredSessionBundle> {
  const cleanCookies = dedupeCookies(payload.cookies);
  if (cleanCookies.length === 0) {
    throw new MippedError("No valid mipped.com cookies were found to save.", { code: "INVALID_COOKIES" });
  }
  const cleanUa = sanitizeSingleLineMeta(payload.userAgent);
  const cleanProxy = sanitizeSingleLineMeta(payload.proxyUrl);
  const bundle: StoredSessionBundle = {
    cookies: cleanCookies,
    ...(cleanUa ? { userAgent: cleanUa } : {}),
    ...(cleanProxy ? { proxyUrl: cleanProxy } : {}),
    ...(payload.account ? { account: payload.account } : {}),
    importedAt: new Date().toISOString(),
  };
  await LocalStorage.setItem(ENCRYPTED_SESSION_STORAGE_KEY, JSON.stringify(bundle));
  // Clear any prior rotated overlay since we just imported a fresh base session.
  await LocalStorage.removeItem(ENCRYPTED_ROTATED_OVERLAY_KEY);
  notifySessionChanged();
  return bundle;
}

export async function clearLocalStorageSession(): Promise<void> {
  await LocalStorage.removeItem(ENCRYPTED_SESSION_STORAGE_KEY);
  await LocalStorage.removeItem(ENCRYPTED_ROTATED_OVERLAY_KEY);
  notifySessionChanged();
}

/**
 * Loads encrypted rotated `Set-Cookie` overrides keyed by `sourceFp`.
 * Automatically discards stale overlays whenever the base cookie source changes.
 */
export async function loadRotatedCookieOverlay(expectedSourceFp: string): Promise<CookieEntry[]> {
  if (!expectedSourceFp || expectedSourceFp === "none") return [];
  try {
    const raw = await LocalStorage.getItem<string>(ENCRYPTED_ROTATED_OVERLAY_KEY);
    if (!raw || !raw.trim()) return [];
    const parsed = JSON.parse(raw) as Partial<RotatedCookieOverlayPayload>;
    if (!parsed || typeof parsed.sourceFp !== "string" || parsed.sourceFp !== expectedSourceFp) {
      await LocalStorage.removeItem(ENCRYPTED_ROTATED_OVERLAY_KEY);
      return [];
    }
    return parseCookiesAny(parsed.cookies ?? []);
  } catch {
    return [];
  }
}

export async function saveRotatedCookieOverlay(sourceFp: string, cookies: CookieEntry[]): Promise<void> {
  if (!sourceFp || sourceFp === "none") return;
  const clean = dedupeCookies(cookies);
  if (clean.length === 0) {
    await LocalStorage.removeItem(ENCRYPTED_ROTATED_OVERLAY_KEY);
    return;
  }
  const payload: RotatedCookieOverlayPayload = {
    sourceFp,
    cookies: clean,
    updatedAt: new Date().toISOString(),
  };
  try {
    await LocalStorage.setItem(ENCRYPTED_ROTATED_OVERLAY_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort encrypted overlay persistence.
  }
}

function buildSessionFingerprint(parts: string[]): string {
  return crypto.createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 24);
}

interface CandidateBundle {
  cookies: CookieEntry[];
  source: CookieSourceKind;
  sourceLabel: string;
  sourceFp: string;
  rotatedOverlayCount: number;
  rotatedOverlayCookies?: CookieEntry[];
  userAgent?: string;
  proxyUrl?: string;
  account?: StoredAccountMeta;
  timestampMs?: number;
  warning?: string;
}

function finalizeResolvedSession(
  candidate: CandidateBundle,
  prefs: ExtensionPreferences,
  flags: { hasSavedLocalStorage: boolean; preferenceOverridesSaved: boolean },
): ResolvedSessionConfig {
  const prefUa = sanitizeSingleLineMeta(prefs.userAgent);
  const userAgent = prefUa || candidate.userAgent || getDefaultUserAgent();
  const userAgentSource: "preference" | "bundle" | "default" = prefUa
    ? "preference"
    : candidate.userAgent
      ? "bundle"
      : "default";

  const warnings: string[] = [];
  if (candidate.warning) warnings.push(candidate.warning);

  // Explicit preference proxy always wins (and throws on invalid syntax when used).
  const prefProxyRaw = sanitizeSingleLineMeta(prefs.proxyUrl);
  let proxyUrl: string | undefined;
  let proxyDisplay: string | undefined;
  let proxySource: "preference" | "bundle" | undefined;

  if (prefProxyRaw) {
    const parsed = parseProxyUrl(prefProxyRaw);
    if (parsed) {
      proxyUrl = parsed.url.toString();
      proxyDisplay = parsed.display;
      proxySource = "preference";
    }
  } else if (candidate.proxyUrl) {
    try {
      const parsed = parseProxyUrl(candidate.proxyUrl);
      if (parsed) {
        proxyUrl = parsed.url.toString();
        proxyDisplay = parsed.display;
        proxySource = "bundle";
      }
    } catch (err) {
      warnings.push(
        err instanceof Error
          ? `Cookie bundle proxy ignored: ${err.message}`
          : "Cookie bundle proxy uses an unsupported protocol (only http:// and https:// are supported).",
      );
    }
  }

  const cleanCookies = dedupeCookies(candidate.cookies);
  const sortedNames = cleanCookies.map((c) => c.name).sort();
  const cookieMaterial = [...cleanCookies]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => `${c.name}=${c.value}`)
    .join(";");

  const fingerprint = buildSessionFingerprint([
    candidate.source,
    candidate.sourceFp,
    userAgent,
    proxyUrl ?? "",
    cookieMaterial,
  ]);

  return {
    cookies: cleanCookies,
    source: candidate.source,
    sourceLabel: candidate.sourceLabel,
    sourceFp: candidate.sourceFp,
    fingerprint,
    hasAuthCookies: hasCoreAuthCookies(cleanCookies),
    hasCfClearance: hasCfClearance(cleanCookies),
    cookieNames: sortedNames,
    userAgent,
    userAgentSource,
    ...(proxyUrl ? { proxyUrl, proxyDisplay, proxySource } : {}),
    ...(candidate.account ? { account: candidate.account } : {}),
    hasSavedLocalStorage: flags.hasSavedLocalStorage,
    preferenceOverridesSaved: flags.preferenceOverridesSaved,
    rotatedOverlayCount: candidate.rotatedOverlayCount,
    rotatedOverlayCookies: dedupeCookies(candidate.rotatedOverlayCookies ?? []),
    ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}),
  };
}

/**
 * Resolves the active Mipped session using freshness-aware precedence:
 * 1. Encrypted `sessionCookies` Extension Preference (when non-empty) + rotated-cookie overlay
 * 2. Encrypted Raycast `LocalStorage` (`importedAt`) vs user-selected `cookieFilePath` (`mtimeMs`):
 *    when both exist with valid cookies, prefers whichever was updated more recently so updating
 *    a cookies.json file on disk or importing fresh clipboard cookies always takes effect immediately.
 * 3. Guest mode (public browsing works without sign-in).
 *
 * Never reads hardcoded personal paths or scrapes local browser profile databases.
 */
export async function resolveSessionConfig(prefs: ExtensionPreferences): Promise<ResolvedSessionConfig> {
  const saved = await loadLocalStorageSession();
  const hasSavedLocalStorage = Boolean(saved && saved.cookies.length > 0);

  // 1. Explicit encrypted Extension Preference `sessionCookies`
  const prefRaw = prefs.sessionCookies?.trim();
  if (prefRaw) {
    try {
      const parsed = parseCookieBundleInput(prefRaw);
      if (parsed.cookies.length > 0) {
        const sourceFp = computeCookieSourceFingerprint("preference", prefRaw);
        const overlay = await loadRotatedCookieOverlay(sourceFp);
        const merged = overlay.length > 0 ? dedupeCookies([...parsed.cookies, ...overlay]) : parsed.cookies;
        return finalizeResolvedSession(
          {
            cookies: merged,
            source: "preference",
            sourceLabel: "Extension Preferences (Session Cookies)",
            sourceFp,
            rotatedOverlayCount: overlay.length,
            rotatedOverlayCookies: overlay,
            userAgent: parsed.userAgent,
            proxyUrl: parsed.proxyUrl,
            account: parsed.account,
          },
          prefs,
          { hasSavedLocalStorage, preferenceOverridesSaved: hasSavedLocalStorage },
        );
      }
      return finalizeResolvedSession(
        {
          cookies: [],
          source: "none",
          sourceLabel: "Guest (No valid preference cookies)",
          sourceFp: "none",
          rotatedOverlayCount: 0,
          userAgent: parsed.userAgent,
          proxyUrl: parsed.proxyUrl,
          warning: "Session Cookies in Extension Preferences did not contain any valid mipped.com cookies.",
        },
        prefs,
        { hasSavedLocalStorage, preferenceOverridesSaved: hasSavedLocalStorage },
      );
    } catch (err) {
      return finalizeResolvedSession(
        {
          cookies: [],
          source: "none",
          sourceLabel: "Guest (Invalid preference cookies)",
          sourceFp: "none",
          rotatedOverlayCount: 0,
          warning: err instanceof Error ? err.message : "Could not parse Session Cookies from Extension Preferences.",
        },
        prefs,
        { hasSavedLocalStorage, preferenceOverridesSaved: hasSavedLocalStorage },
      );
    }
  }

  // 2A. Encrypted LocalStorage candidate (Cookie Manager / Clipboard Import)
  let localCandidate: CandidateBundle | null = null;
  if (saved && saved.cookies.length > 0) {
    const importedAtMs = Date.parse(saved.importedAt);
    const sourceFp = computeCookieSourceFingerprint(
      "local-storage",
      `${saved.importedAt}\0${saved.cookies.map((c) => `${c.name}=${c.value}`).join(";")}`,
    );
    localCandidate = {
      cookies: saved.cookies,
      source: "local-storage",
      sourceLabel: "Cookie Manager (Encrypted LocalStorage)",
      sourceFp,
      rotatedOverlayCount: 0,
      userAgent: saved.userAgent,
      proxyUrl: saved.proxyUrl,
      account: saved.account,
      timestampMs: Number.isFinite(importedAtMs) ? importedAtMs : 0,
    };
  }

  // 2B. User-selected Cookie File candidate (`cookieFilePath` preference)
  let fileCandidate: CandidateBundle | null = null;
  const cookieFileRaw = prefs.cookieFilePath?.trim();
  if (cookieFileRaw) {
    const resolvedPath = expandHomePath(cookieFileRaw);
    const fileLabel = `Cookie File (${path.basename(resolvedPath)})`;
    try {
      if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
        fileCandidate = {
          cookies: [],
          source: "cookie-file",
          sourceLabel: fileLabel,
          sourceFp: "none",
          rotatedOverlayCount: 0,
          warning: "Configured Cookie File could not be found.",
        };
      } else {
        const stat = fs.statSync(resolvedPath);
        if (stat.size > 5 * 1024 * 1024) {
          fileCandidate = {
            cookies: [],
            source: "cookie-file",
            sourceLabel: fileLabel,
            sourceFp: "none",
            rotatedOverlayCount: 0,
            warning: "Configured Cookie File exceeds the 5 MB safety limit.",
          };
        } else {
          const content = fs.readFileSync(resolvedPath, "utf8");
          const parsed = parseCookieBundleInput(content);
          const sourceFp = computeCookieSourceFingerprint("cookie-file", `${resolvedPath}\0${stat.mtimeMs}`);
          fileCandidate = {
            cookies: parsed.cookies,
            source: "cookie-file",
            sourceLabel: fileLabel,
            sourceFp,
            rotatedOverlayCount: 0,
            userAgent: parsed.userAgent,
            proxyUrl: parsed.proxyUrl,
            account: parsed.account,
            timestampMs: stat.mtimeMs,
            ...(parsed.cookies.length === 0
              ? { warning: "No valid mipped.com cookies were found in the Cookie File." }
              : {}),
          };
        }
      }
    } catch (err) {
      fileCandidate = {
        cookies: [],
        source: "cookie-file",
        sourceLabel: fileLabel,
        sourceFp: "none",
        rotatedOverlayCount: 0,
        warning: err instanceof Error ? err.message : "Could not read the configured Cookie File.",
      };
    }
  }

  // Smart freshness precedence: if BOTH LocalStorage and Cookie File have valid cookies, newer wins!
  // Apply encrypted rotated-cookie overlay ONLY on the winning candidate so the losing source never evicts it.
  let winner: CandidateBundle | null = null;
  if (localCandidate && fileCandidate && fileCandidate.cookies.length > 0) {
    const fileMtime = fileCandidate.timestampMs ?? 0;
    const localImported = localCandidate.timestampMs ?? 0;
    winner = fileMtime > localImported ? fileCandidate : localCandidate;
  } else if (localCandidate) {
    winner = localCandidate;
  } else if (fileCandidate) {
    winner = fileCandidate;
  }

  if (winner) {
    if (winner.cookies.length > 0 && winner.sourceFp !== "none") {
      const overlay = await loadRotatedCookieOverlay(winner.sourceFp);
      if (overlay.length > 0) {
        winner = {
          ...winner,
          cookies: dedupeCookies([...winner.cookies, ...overlay]),
          rotatedOverlayCount: overlay.length,
          rotatedOverlayCookies: overlay,
        };
      }
    }
    return finalizeResolvedSession(winner, prefs, {
      hasSavedLocalStorage,
      preferenceOverridesSaved: false,
    });
  }

  return finalizeResolvedSession(
    {
      cookies: [],
      source: "none",
      sourceLabel: "Guest (Public Mode)",
      sourceFp: "none",
      rotatedOverlayCount: 0,
    },
    prefs,
    { hasSavedLocalStorage: false, preferenceOverridesSaved: false },
  );
}
