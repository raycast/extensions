import crypto from "node:crypto";
import fs from "node:fs";
import { LocalStorage } from "@raycast/api";
import { FourPdaError } from "./errors";
import type {
  ActiveCookieSource,
  CookieEntry,
  ExtensionPreferences,
  ResolvedSessionInfo,
  StoredCookieBundle,
} from "./types";

const LOCAL_STORAGE_COOKIES_KEY = "fourpda.session.cookies.v1";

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

function is4pdaCookieDomain(domain?: string): boolean {
  if (!domain) return true;
  const d = domain.trim().toLowerCase().replace(/^\./, "");
  return d === "4pda.to" || d.endsWith(".4pda.to") || d === "4pda.ru" || d === "www.4pda.ru";
}

export function extractStoredMemberId(cookies: CookieEntry[]): number | undefined {
  const entry = cookies.find((c) => c.name === "member_id");
  if (!entry?.value) return undefined;
  const trimmed = entry.value.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export function normalizeExpirySeconds(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
}

export function dedupeCookies(list: CookieEntry[]): CookieEntry[] {
  const byName = new Map<string, CookieEntry>();
  for (const c of list) {
    const name = c.name?.trim();
    const value = c.value?.trim();
    if (!name || !value) continue;
    if (/[\r\n\0]/.test(name) || /[\r\n\0]/.test(value)) continue;
    byName.set(name, {
      name,
      value,
      domain: c.domain?.trim() || ".4pda.to",
      path: c.path?.trim() || "/",
      ...(c.secure !== undefined ? { secure: Boolean(c.secure) } : {}),
      ...(c.httpOnly !== undefined ? { httpOnly: Boolean(c.httpOnly) } : {}),
      ...(c.expires !== undefined ? { expires: normalizeExpirySeconds(c.expires) } : {}),
    });
  }
  return Array.from(byName.values());
}

export function hasCoreAuthCookies(cookies: CookieEntry[]): boolean {
  const names = new Set(cookies.filter((c) => c.value).map((c) => c.name));
  return names.has("member_id") && names.has("pass_hash");
}

/**
 * Builds cookie entries directly from `member_id` + `pass_hash` (+ optional `cf_clearance`).
 */
export function buildAuthCookieEntries(input: {
  memberId: string;
  passHash: string;
  cfClearance?: string;
}): CookieEntry[] {
  const memberId = input.memberId.trim();
  const passHash = input.passHash.trim();
  const cfClearance = input.cfClearance?.trim();

  if (!/^\d+$/.test(memberId) || Number(memberId) <= 0) {
    throw new FourPdaError("Member ID must be a positive integer.", { code: "INVALID_COOKIES" });
  }
  if (!passHash || /[\s;\r\n]/.test(passHash)) {
    throw new FourPdaError("pass_hash cannot be empty or contain spaces/semicolons.", { code: "INVALID_COOKIES" });
  }

  const list: CookieEntry[] = [
    { name: "member_id", value: memberId, domain: ".4pda.to", path: "/" },
    { name: "pass_hash", value: passHash, domain: ".4pda.to", path: "/" },
  ];

  if (cfClearance) {
    list.push({ name: "cf_clearance", value: cfClearance, domain: ".4pda.to", path: "/" });
  }

  return dedupeCookies(list);
}

/**
 * Parses cookies from any standard cross-browser format:
 * 1. Cookie-Editor / EditThisCookie JSON array
 * 2. JSON object dict (`{ member_id, pass_hash }`) or `{ cookies: [...] }` bundle
 * 3. Netscape cookies.txt (7 tab-separated columns, supporting `#HttpOnly_`, isolated to 4pda domains)
 * 4. Raw HTTP `Cookie:` header string (tolerating optional `Cookie:` prefix) or newline-separated `name=value` lines
 */
export function parseCookiesAny(input: unknown): CookieEntry[] {
  if (Array.isArray(input)) {
    const out: CookieEntry[] = [];
    for (const item of input) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.name !== "string" || obj.value === undefined || obj.value === null) continue;
      const domain = typeof obj.domain === "string" ? obj.domain.trim() : ".4pda.to";
      if (!is4pdaCookieDomain(domain)) continue;
      const expires = normalizeExpirySeconds(obj.expires ?? obj.expirationDate ?? obj.expiry);
      out.push({
        name: obj.name.trim(),
        value: String(obj.value).trim(),
        domain: domain.replace(/4pda\.ru$/i, "4pda.to") || ".4pda.to",
        path: typeof obj.path === "string" && obj.path.trim() ? obj.path.trim() : "/",
        ...(obj.secure !== undefined ? { secure: Boolean(obj.secure) } : {}),
        ...(obj.httpOnly !== undefined ? { httpOnly: Boolean(obj.httpOnly) } : {}),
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
    const out: CookieEntry[] = [];
    for (const [k, v] of Object.entries(obj)) {
      const name = k.trim();
      if (!name || COOKIE_ATTR_NAMES.has(name.toLowerCase())) continue;
      if (v === undefined || v === null) continue;
      out.push({
        name,
        value: String(v).trim(),
        domain: ".4pda.to",
        path: "/",
      });
    }
    return dedupeCookies(out);
  }

  if (typeof input !== "string") {
    throw new FourPdaError(`Unsupported cookie input type: ${typeof input}`, { code: "INVALID_COOKIES" });
  }

  let text = input.trim();
  if (!text) return [];

  // JSON array or object
  if (text.startsWith("{") || text.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new FourPdaError(`Invalid JSON cookie payload: ${(err as Error).message}`, { code: "INVALID_COOKIES" });
    }
    return parseCookiesAny(parsed);
  }

  // Netscape cookies.txt (must NOT fall through to Cookie header parser if tab-delimited)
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
      if (!domain || !is4pdaCookieDomain(domain)) continue;
      const expires = normalizeExpirySeconds(expStr);
      out.push({
        name: name.trim(),
        value: value.trim(),
        domain: domain.replace(/4pda\.ru$/i, "4pda.to"),
        path: cpath.trim() || "/",
        secure: secureStr.trim().toUpperCase() === "TRUE",
        httpOnly: isHttpOnly,
        ...(expires !== undefined ? { expires } : {}),
      });
    }
    return dedupeCookies(out);
  }

  // Raw HTTP Cookie header or newline-delimited key=value pairs
  if (/^cookie\s*:/i.test(text)) {
    text = text.slice(text.indexOf(":") + 1).trim();
  }
  const out: CookieEntry[] = [];
  for (const chunk of text.split(/[;\r\n]+/)) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const name = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!name || !value || COOKIE_ATTR_NAMES.has(name.toLowerCase())) continue;
    out.push({ name, value, domain: ".4pda.to", path: "/" });
  }
  return dedupeCookies(out);
}

/** Loads cookies saved in Raycast's encrypted LocalStorage. */
export async function loadLocalStorageCookies(): Promise<StoredCookieBundle | null> {
  try {
    const raw = await LocalStorage.getItem<string>(LOCAL_STORAGE_COOKIES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCookieBundle>;
    if (!parsed || !Array.isArray(parsed.cookies)) return null;
    const clean = dedupeCookies(parsed.cookies);
    if (clean.length === 0) return null;
    return {
      cookies: clean,
      source: typeof parsed.source === "string" ? parsed.source : "session-manager",
      updated_at: typeof parsed.updated_at === "string" ? parsed.updated_at : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** Persists cookies into Raycast's encrypted LocalStorage (never plaintext Cache). */
export async function saveLocalStorageCookies(cookies: CookieEntry[], source = "session-manager"): Promise<void> {
  const clean = dedupeCookies(cookies);
  if (clean.length === 0) {
    throw new FourPdaError("No valid 4pda.to cookies were found to save.", { code: "INVALID_COOKIES" });
  }
  const bundle: StoredCookieBundle = {
    cookies: clean,
    source,
    updated_at: new Date().toISOString(),
  };
  await LocalStorage.setItem(LOCAL_STORAGE_COOKIES_KEY, JSON.stringify(bundle));
}

/** Removes cookies saved in Raycast's encrypted LocalStorage. */
export async function clearLocalStorageCookies(): Promise<void> {
  await LocalStorage.removeItem(LOCAL_STORAGE_COOKIES_KEY);
}

function buildSessionFingerprint(cookies: CookieEntry[], prefs: ExtensionPreferences): string {
  const sorted = [...cookies].sort((a, b) => a.name.localeCompare(b.name));
  const h = crypto.createHash("sha256");
  for (const c of sorted) {
    h.update(c.name);
    h.update("=");
    h.update(c.value);
    h.update(";");
  }
  h.update("|ua=");
  h.update((prefs.userAgent || "").trim());
  h.update("|proxy=");
  h.update((prefs.proxyUrl || "").trim());
  return h.digest("hex").slice(0, 24);
}

function makeResolved(
  cookies: CookieEntry[],
  source: ActiveCookieSource,
  sourceLabel: string,
  prefs: ExtensionPreferences,
  warning?: string,
): ResolvedSessionInfo {
  const clean = dedupeCookies(cookies);
  return {
    cookies: clean,
    source,
    sourceLabel,
    fingerprint: buildSessionFingerprint(clean, prefs),
    hasAuthCookies: hasCoreAuthCookies(clean),
    hasCfClearance: clean.some((c) => c.name === "cf_clearance"),
    memberId: extractStoredMemberId(clean),
    cookieNames: clean.map((c) => c.name).sort(),
    ...(warning ? { warning } : {}),
  };
}

/**
 * Resolves the active 4PDA session cookies using this deterministic priority:
 * 1. Raycast encrypted LocalStorage (configured in My 4PDA Session & Cookie Manager)
 * 2. Extension Preference `sessionCookies` (encrypted password field)
 * 3. Extension Preference `cookieFilePath` (user-selected JSON or Netscape cookies.txt file)
 * 4. Guest mode (no cookies; public browsing, news, and DevDB continue working)
 */
export async function resolveActiveSession(prefs: ExtensionPreferences): Promise<ResolvedSessionInfo> {
  const stored = await loadLocalStorageCookies();
  if (stored && stored.cookies.length > 0) {
    return makeResolved(stored.cookies, "local-storage", "Saved Session (Encrypted LocalStorage)", prefs);
  }

  const prefRaw = prefs.sessionCookies?.trim();
  if (prefRaw) {
    try {
      const parsed = parseCookiesAny(prefRaw);
      if (parsed.length > 0) {
        return makeResolved(parsed, "preferences", "Extension Preferences (Session Cookies)", prefs);
      }
      return makeResolved(
        [],
        "none",
        "Guest (No valid cookies)",
        prefs,
        "Session Cookies in Extension Preferences did not contain any recognized 4pda.to cookie pairs.",
      );
    } catch (err) {
      return makeResolved(
        [],
        "none",
        "Guest (Invalid preference cookies)",
        prefs,
        err instanceof Error ? err.message : "Could not parse Session Cookies from Extension Preferences.",
      );
    }
  }

  const cookieFile = prefs.cookieFilePath?.trim();
  if (cookieFile) {
    try {
      if (!fs.existsSync(cookieFile) || !fs.statSync(cookieFile).isFile()) {
        return makeResolved([], "none", "Guest (Cookie file missing)", prefs, "Configured Cookie File does not exist.");
      }
      const stat = fs.statSync(cookieFile);
      if (stat.size > 2 * 1024 * 1024) {
        return makeResolved(
          [],
          "none",
          "Guest (Cookie file too large)",
          prefs,
          "Configured Cookie File exceeds the 2 MB safety limit.",
        );
      }
      const content = fs.readFileSync(cookieFile, "utf8");
      const parsed = parseCookiesAny(content);
      if (parsed.length > 0) {
        return makeResolved(parsed, "cookie-file", "Cookie File (Extension Preferences)", prefs);
      }
      return makeResolved(
        [],
        "none",
        "Guest (No 4pda.to cookies in file)",
        prefs,
        "No 4pda.to cookies were found in the selected Cookie File.",
      );
    } catch (err) {
      return makeResolved(
        [],
        "none",
        "Guest (Cookie file error)",
        prefs,
        err instanceof Error ? err.message : "Could not read the selected Cookie File.",
      );
    }
  }

  return makeResolved([], "none", "Guest (Public Mode)", prefs);
}
