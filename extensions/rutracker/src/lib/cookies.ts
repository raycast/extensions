import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorage } from "@raycast/api";
import { RuTrackerError } from "./errors";
import type {
  CookieEntry,
  CookieSourceKind,
  ExtensionPreferences,
  ResolvedSessionConfig,
  StoredAccountMeta,
  StoredSessionBundle,
} from "./types";
import { DEFAULT_SITE_ORIGIN, normalizeSiteOrigin, parseProxyUrl } from "./urls";

const SESSION_STORAGE_KEY = "rutracker_session_bundle_v1";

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

const BARE_SESSION_RE = /^[A-Za-z0-9._~:/+-]{8,512}$/;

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

export function normalizeExpirySeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
}

export function isRuTrackerCookieDomain(domain?: string, siteOrigin = DEFAULT_SITE_ORIGIN): boolean {
  if (!domain) return true;
  const d = domain.trim().toLowerCase().replace(/^\./, "");
  const siteHost = new URL(siteOrigin).hostname.toLowerCase();
  return d === "rutracker.org" || d.endsWith(".rutracker.org") || d === siteHost || d.endsWith(`.${siteHost}`);
}

export function hasCoreAuthCookies(cookies: CookieEntry[]): boolean {
  return cookies.some((c) => c.name === "bb_session" && Boolean(c.value?.trim()));
}

export function hasCfClearance(cookies: CookieEntry[]): boolean {
  return cookies.some((c) => c.name === "cf_clearance" && Boolean(c.value?.trim()));
}

export function dedupeCookies(list: CookieEntry[], defaultDomain = ".rutracker.org"): CookieEntry[] {
  const byName = new Map<string, CookieEntry>();
  for (const c of list) {
    const name = c.name?.trim();
    const value = c.value?.trim();
    if (!name || !value) continue;
    const normExp = normalizeExpirySeconds(c.expires);
    byName.set(name, {
      name,
      value,
      domain: c.domain?.trim() || defaultDomain,
      path: c.path?.trim() || "/",
      ...(c.secure !== undefined ? { secure: Boolean(c.secure) } : {}),
      ...(c.httpOnly !== undefined ? { httpOnly: Boolean(c.httpOnly) } : {}),
      ...(normExp !== undefined ? { expires: normExp } : {}),
    });
  }
  return Array.from(byName.values());
}

function defaultDomainForOrigin(siteOrigin: string): string {
  try {
    return `.${new URL(siteOrigin).hostname.toLowerCase()}`;
  } catch {
    return ".rutracker.org";
  }
}

/**
 * Parses RuTracker cookies from any cross-browser format:
 * 1. Cookie-Editor / EditThisCookie JSON array
 * 2. JSON key-value object (`{ bb_session, cf_clearance }`) or `{ cookies: [...] }` bundle
 * 3. Netscape `cookies.txt` (7 tab-separated columns, `#HttpOnly_`, domain-filtered)
 * 4. Raw HTTP `Cookie:` header string (optional `Cookie:` prefix)
 * 5. Bare `bb_session` cookie value
 */
export function parseCookiesInput(input: unknown, siteOrigin = DEFAULT_SITE_ORIGIN): CookieEntry[] {
  const defaultDomain = defaultDomainForOrigin(siteOrigin);

  if (Array.isArray(input)) {
    const out: CookieEntry[] = [];
    for (const item of input) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.name !== "string" || obj.value === undefined || obj.value === null) continue;
      const domain = typeof obj.domain === "string" ? obj.domain.trim() : defaultDomain;
      if (!isRuTrackerCookieDomain(domain, siteOrigin)) continue;
      const expires = normalizeExpirySeconds(obj.expires ?? obj.expirationDate ?? obj.expiry);
      out.push({
        name: obj.name.trim(),
        value: String(obj.value).trim(),
        domain: domain || defaultDomain,
        path: typeof obj.path === "string" && obj.path.trim() ? obj.path.trim() : "/",
        ...(obj.secure !== undefined ? { secure: Boolean(obj.secure) } : {}),
        ...(obj.httpOnly !== undefined ? { httpOnly: Boolean(obj.httpOnly) } : {}),
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    return dedupeCookies(out, defaultDomain);
  }

  if (input && typeof input === "object") {
    const obj = input as Record<string, unknown>;
    if ("cookies" in obj && (Array.isArray(obj.cookies) || (obj.cookies && typeof obj.cookies === "object"))) {
      return parseCookiesInput(obj.cookies, siteOrigin);
    }
    const out: CookieEntry[] = [];
    for (const [k, v] of Object.entries(obj)) {
      const name = k.trim();
      if (!name || COOKIE_ATTR_NAMES.has(name.toLowerCase())) continue;
      if (v === undefined || v === null || typeof v === "object") continue;
      out.push({
        name,
        value: String(v).trim(),
        domain: defaultDomain,
        path: "/",
      });
    }
    return dedupeCookies(out, defaultDomain);
  }

  if (typeof input !== "string") {
    throw new RuTrackerError("Unsupported cookie payload type.", {
      code: "INVALID_COOKIES",
      hint: "Paste a raw Cookie header, Cookie-Editor JSON, Netscape cookies.txt, or a bare bb_session value.",
    });
  }

  let text = input.trim();
  if (!text) return [];

  // Format 1 & 2: JSON array or object
  if (text.startsWith("{") || text.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new RuTrackerError("Invalid JSON cookie payload.", {
        code: "INVALID_COOKIES",
        hint: "Ensure the JSON export is valid or paste a raw Cookie header string instead.",
      });
    }
    return parseCookiesInput(parsed, siteOrigin);
  }

  // Format 3: Netscape cookies.txt (must NOT fall through to Cookie header parser)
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
    for (const ln of lines) {
      if (ln.startsWith("#") && !ln.startsWith("#HttpOnly_")) continue;
      const isHttpOnly = ln.startsWith("#HttpOnly_");
      const parts = ln.replace(/^#HttpOnly_/, "").split("\t");
      if (parts.length < 7) continue;
      const [domainRaw, , cpath, secureStr, expStr, name, ...rest] = parts;
      const value = rest.join("\t");
      const domain = domainRaw.trim();
      if (!domain || !isRuTrackerCookieDomain(domain, siteOrigin)) continue;
      const expires = normalizeExpirySeconds(expStr);
      out.push({
        name: name.trim(),
        value: value.trim(),
        domain,
        path: cpath.trim() || "/",
        secure: secureStr.trim().toUpperCase() === "TRUE",
        httpOnly: isHttpOnly,
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    return dedupeCookies(out, defaultDomain);
  }

  // Strip optional leading "Cookie:" header name
  if (/^cookie\s*:/i.test(text)) {
    text = text.slice(text.indexOf(":") + 1).trim();
  }

  // Format 5: Bare bb_session value (single token without `=` or `;`)
  if (
    !text.includes("=") &&
    !text.includes(";") &&
    !text.includes("\n") &&
    !text.includes("\r") &&
    !text.includes("\t") &&
    BARE_SESSION_RE.test(text)
  ) {
    return dedupeCookies(
      [
        {
          name: "bb_session",
          value: text,
          domain: defaultDomain,
          path: "/forum/",
        },
      ],
      defaultDomain,
    );
  }

  // Format 4: Raw HTTP Cookie header (`name=value; name2=value2`)
  const out: CookieEntry[] = [];
  for (const chunk of text.split(";")) {
    const eq = chunk.indexOf("=");
    if (eq <= 0) continue;
    const name = chunk.slice(0, eq).trim();
    const value = chunk.slice(eq + 1).trim();
    if (!name || !value || COOKIE_ATTR_NAMES.has(name.toLowerCase())) continue;
    out.push({
      name,
      value,
      domain: defaultDomain,
      path: "/",
    });
  }
  return dedupeCookies(out, defaultDomain);
}

export interface ParsedCookieBundle {
  cookies: CookieEntry[];
  userAgent?: string;
  proxyUrl?: string;
  account?: StoredAccountMeta;
}

function extractValidatedAccount(account: unknown, cookies: CookieEntry[]): StoredAccountMeta | undefined {
  if (!account || typeof account !== "object") return undefined;
  if (!hasCoreAuthCookies(cookies)) return undefined;
  const obj = account as Record<string, unknown>;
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

function extractBundleMetadata(
  obj: Record<string, unknown>,
  cookies: CookieEntry[],
): Omit<ParsedCookieBundle, "cookies"> {
  const rawUa =
    typeof obj.user_agent === "string"
      ? obj.user_agent.trim()
      : typeof obj.userAgent === "string"
        ? obj.userAgent.trim()
        : "";
  const rawProxy =
    typeof obj.proxy_url === "string"
      ? obj.proxy_url.trim()
      : typeof obj.proxyUrl === "string"
        ? obj.proxyUrl.trim()
        : typeof obj.proxy === "string"
          ? obj.proxy.trim()
          : "";
  const account = extractValidatedAccount(obj.account, cookies);
  return {
    ...(rawUa ? { userAgent: rawUa } : {}),
    ...(rawProxy ? { proxyUrl: rawProxy } : {}),
    ...(account ? { account } : {}),
  };
}

/**
 * Parses cookies AND optional JSON bundle metadata (`user_agent`/`userAgent`, `proxy`/`proxy_url`/`proxyUrl`,
 * `account`) so Cloudflare `cf_clearance` cookies retain their bound browser User-Agent and proxy.
 */
export function parseCookieBundleInput(input: unknown, siteOrigin = DEFAULT_SITE_ORIGIN): ParsedCookieBundle {
  const cookies = parseCookiesInput(input, siteOrigin);
  let rawObj: Record<string, unknown> | null = null;

  if (input && typeof input === "object" && !Array.isArray(input)) {
    rawObj = input as Record<string, unknown>;
  } else if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          rawObj = parsed as Record<string, unknown>;
        }
      } catch {
        // Already validated by parseCookiesInput above.
      }
    }
  }

  if (!rawObj) {
    return { cookies };
  }
  return {
    cookies,
    ...extractBundleMetadata(rawObj, cookies),
  };
}

/** Reads cookies and optional bundle metadata (`user_agent`, `proxy`, `account`) from a user-selected file. */
export function parseCookieBundleFromFile(filePath: string, siteOrigin = DEFAULT_SITE_ORIGIN): ParsedCookieBundle {
  const expanded = expandHomePath(filePath);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(expanded);
  } catch {
    throw new RuTrackerError("Configured Cookie File could not be found.", {
      code: "INVALID_COOKIES",
      hint: "Select a valid JSON or Netscape cookies.txt file in Extension Preferences, or clear the Cookie File field.",
    });
  }
  if (!stat.isFile()) {
    throw new RuTrackerError("Configured Cookie File path is not a regular file.", {
      code: "INVALID_COOKIES",
      hint: "Select an exported JSON or Netscape cookies.txt file in Extension Preferences.",
    });
  }
  if (stat.size > 5 * 1024 * 1024) {
    throw new RuTrackerError("Configured Cookie File exceeds the 5 MB limit.", {
      code: "INVALID_COOKIES",
      hint: "Export only RuTracker cookies (JSON or Netscape cookies.txt).",
    });
  }

  let content: string;
  try {
    content = fs.readFileSync(expanded, "utf8");
  } catch {
    throw new RuTrackerError("Unable to read the configured Cookie File.", {
      code: "INVALID_COOKIES",
      hint: "Verify file permissions or paste cookies directly in Session & Cookie Manager.",
    });
  }

  return parseCookieBundleInput(content, siteOrigin);
}

/** Reads cookies from a user-selected local JSON or Netscape cookies.txt file. */
export function parseCookiesFromFile(filePath: string, siteOrigin = DEFAULT_SITE_ORIGIN): CookieEntry[] {
  return parseCookieBundleFromFile(filePath, siteOrigin).cookies;
}

export function expandHomePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export function resolveDownloadDirectory(prefDir?: string): string {
  const trimmed = prefDir?.trim();
  if (trimmed) {
    return expandHomePath(trimmed);
  }
  return path.join(os.homedir(), "Downloads");
}

// ---------------------------------------------------------------------------
// Encrypted LocalStorage persistence (NEVER plaintext Cache!)
// ---------------------------------------------------------------------------

export async function readStoredSessionBundle(): Promise<StoredSessionBundle | null> {
  try {
    const raw = await LocalStorage.getItem<string>(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionBundle> | null;
    if (!parsed || !Array.isArray(parsed.cookies)) return null;
    const cookies = dedupeCookies(
      parsed.cookies.filter(
        (c): c is CookieEntry =>
          Boolean(c) && typeof c === "object" && typeof c.name === "string" && typeof c.value === "string",
      ),
    );
    return {
      cookies,
      ...(typeof parsed.userAgent === "string" && parsed.userAgent.trim()
        ? { userAgent: parsed.userAgent.trim() }
        : {}),
      ...(typeof parsed.proxyUrl === "string" && parsed.proxyUrl.trim() ? { proxyUrl: parsed.proxyUrl.trim() } : {}),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
      ...(parsed.account && typeof parsed.account.username === "string" ? { account: parsed.account } : {}),
    };
  } catch {
    return null;
  }
}

export async function saveStoredSessionBundle(input: {
  cookies: CookieEntry[];
  userAgent?: string;
  proxyUrl?: string;
  account?: StoredAccountMeta;
}): Promise<StoredSessionBundle> {
  const bundle: StoredSessionBundle = {
    cookies: dedupeCookies(input.cookies),
    ...(input.userAgent?.trim() ? { userAgent: input.userAgent.trim() } : {}),
    ...(input.proxyUrl?.trim() ? { proxyUrl: input.proxyUrl.trim() } : {}),
    updatedAt: new Date().toISOString(),
    ...(input.account ? { account: input.account } : {}),
  };
  await LocalStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(bundle));
  notifySessionChanged();
  return bundle;
}

export async function clearStoredSessionBundle(): Promise<void> {
  await LocalStorage.removeItem(SESSION_STORAGE_KEY);
  notifySessionChanged();
}

export async function updateStoredAccountMeta(account: StoredAccountMeta): Promise<void> {
  const existing = await readStoredSessionBundle();
  if (!existing || existing.cookies.length === 0) return;
  const updated: StoredSessionBundle = {
    ...existing,
    account,
  };
  try {
    await LocalStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Best-effort account metadata update.
  }
}

function computeAuthFingerprint(parts: string[]): string {
  return crypto.createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 24);
}

/**
 * Resolves the active session configuration from Raycast's encrypted `LocalStorage`,
 * encrypted `sessionCookies` preference, or optional `cookieFilePath` file preference.
 */
export async function resolveSessionConfig(prefs: ExtensionPreferences): Promise<ResolvedSessionConfig> {
  const siteOrigin = normalizeSiteOrigin(prefs.siteOrigin);
  const prefProxy = parseProxyUrl(prefs.proxyUrl);
  const downloadDirectory = resolveDownloadDirectory(prefs.downloadDirectory);

  const stored = await readStoredSessionBundle();
  let cookies: CookieEntry[] = [];
  let cookieSource: CookieSourceKind = "none";
  let cookieSourceLabel = "Not Configured (Guest Mode)";
  let account: StoredAccountMeta | undefined;
  let bundleUserAgent: string | undefined;
  let bundleProxyRaw: string | undefined;

  if (stored && stored.cookies.length > 0) {
    cookies = stored.cookies;
    cookieSource = "local_storage";
    cookieSourceLabel = "Cookie Manager (Encrypted LocalStorage)";
    account = stored.account;
    bundleUserAgent = stored.userAgent;
    bundleProxyRaw = stored.proxyUrl;
  } else if (prefs.sessionCookies?.trim()) {
    const parsedBundle = parseCookieBundleInput(prefs.sessionCookies, siteOrigin);
    if (parsedBundle.cookies.length > 0) {
      cookies = parsedBundle.cookies;
      cookieSource = "preference";
      cookieSourceLabel = "Extension Preferences (Session Cookies)";
      account = parsedBundle.account;
      bundleUserAgent = parsedBundle.userAgent;
      bundleProxyRaw = parsedBundle.proxyUrl;
    }
  } else if (prefs.cookieFilePath?.trim()) {
    const parsedBundle = parseCookieBundleFromFile(prefs.cookieFilePath, siteOrigin);
    if (parsedBundle.cookies.length > 0) {
      cookies = parsedBundle.cookies;
      cookieSource = "file";
      cookieSourceLabel = `Cookie File (${path.basename(prefs.cookieFilePath.trim())})`;
      account = parsedBundle.account;
      bundleUserAgent = parsedBundle.userAgent;
      bundleProxyRaw = parsedBundle.proxyUrl;
    }
  }

  let parsedProxy = prefProxy;
  if (!parsedProxy && bundleProxyRaw) {
    try {
      parsedProxy = parseProxyUrl(bundleProxyRaw);
    } catch {
      // Ignore unsupported proxy schemes inside external JSON bundles when no explicit preference is set.
    }
  }

  const userAgent =
    cookieSource === "local_storage"
      ? bundleUserAgent || prefs.userAgent?.trim() || getDefaultUserAgent()
      : prefs.userAgent?.trim() || bundleUserAgent || getDefaultUserAgent();

  const cookieNames = cookies.map((c) => c.name);
  const cookieMaterial = cookies.map((c) => `${c.name}=${c.value}`).join(";");
  const authFingerprint = computeAuthFingerprint([
    siteOrigin,
    parsedProxy?.url.toString() ?? "",
    userAgent,
    cookieSource,
    cookieMaterial,
  ]);

  return {
    siteOrigin,
    ...(parsedProxy ? { proxyUrl: parsedProxy.url.toString(), proxyDisplay: parsedProxy.display } : {}),
    userAgent,
    downloadDirectory,
    cookies,
    cookieSource,
    cookieSourceLabel,
    hasAuthCookies: hasCoreAuthCookies(cookies),
    hasCfClearance: hasCfClearance(cookies),
    cookieNames,
    ...(account ? { account } : {}),
    authFingerprint,
  };
}
