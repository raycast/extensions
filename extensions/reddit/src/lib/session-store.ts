import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { dedupeCookies, parseCookiesAny, validateAccountMetaForCookies } from "./cookies";
import type { CookieSource, ExtensionPreferences, StoredAccountMeta, StoredCookie, StoredSessionBundle } from "./types";

const SESSION_STORAGE_KEY = "reddit-session-bundle-v1";
const MAX_COOKIE_FILE_BYTES = 512 * 1024; // 512 KB cap for user-selected cookie files

export interface ActiveSessionConfig {
  cookies: StoredCookie[];
  source: CookieSource;
  account?: StoredAccountMeta;
  fingerprint: string;
  warning?: string;
}

const sessionListeners = new Set<() => void>();

export function subscribeSessionChanges(listener: () => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function notifySessionChanged(): void {
  for (const listener of sessionListeners) {
    try {
      listener();
    } catch {
      // Ignore listener callback errors.
    }
  }
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function expandHomeDir(filePath: string): string {
  const trimmed = filePath.trim();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

/** Reads the encrypted session bundle from Raycast LocalStorage (returns null if absent or invalid). */
export async function readLocalSessionBundle(): Promise<StoredSessionBundle | null> {
  try {
    const raw = await LocalStorage.getItem<string>(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    const cookies = parseCookiesAny(obj.cookies ?? []);
    if (cookies.length === 0) return null;
    const account = validateAccountMetaForCookies(obj.account, cookies);
    const updatedAt = typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : new Date().toISOString();
    return {
      cookies,
      updatedAt,
      ...(account ? { account } : {}),
    };
  } catch {
    return null;
  }
}

/** Persists session cookies into Raycast's encrypted LocalStorage (never plaintext Cache). */
export async function saveLocalSessionBundle(
  cookies: StoredCookie[],
  account?: StoredAccountMeta,
): Promise<StoredSessionBundle> {
  const deduped = dedupeCookies(cookies);
  const validAccount = validateAccountMetaForCookies(account, deduped);
  const bundle: StoredSessionBundle = {
    cookies: deduped,
    updatedAt: new Date().toISOString(),
    ...(validAccount ? { account: validAccount } : {}),
  };
  await LocalStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(bundle));
  notifySessionChanged();
  return bundle;
}

/** Updates only the cached verified account metadata inside encrypted LocalStorage (if a LocalStorage session exists). */
export async function updateLocalSessionAccount(account: StoredAccountMeta): Promise<void> {
  const existing = await readLocalSessionBundle();
  if (!existing) return;
  const validAccount = validateAccountMetaForCookies(account, existing.cookies);
  if (!validAccount) return;
  const updated: StoredSessionBundle = {
    ...existing,
    account: validAccount,
  };
  await LocalStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
}

/** Updates refreshed cookies (e.g. renewed `token_v2`) inside encrypted LocalStorage when LocalStorage is the active source. */
export async function persistRefreshedLocalCookies(
  cookies: StoredCookie[],
  account?: StoredAccountMeta,
): Promise<void> {
  const existing = await readLocalSessionBundle();
  if (!existing) return;
  const deduped = dedupeCookies(cookies);
  if (deduped.length === 0) return;
  const validAccount = validateAccountMetaForCookies(account ?? existing.account, deduped);
  const updated: StoredSessionBundle = {
    cookies: deduped,
    updatedAt: new Date().toISOString(),
    ...(validAccount ? { account: validAccount } : {}),
  };
  await LocalStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updated));
}

/** Clears stored session cookies from Raycast's encrypted LocalStorage. */
export async function clearLocalSessionBundle(): Promise<void> {
  await LocalStorage.removeItem(SESSION_STORAGE_KEY);
  notifySessionChanged();
}

/**
 * Loads the active session configuration in strict priority order:
 * 1. Encrypted Raycast LocalStorage (saved via Account & Session form)
 * 2. Encrypted `sessionCookies` extension preference
 * 3. User-selected `cookieFilePath` extension preference (never hardcoded, never scrapes browser SQLite)
 * 4. Anonymous mode (no cookies)
 */
export async function loadActiveSessionConfig(): Promise<ActiveSessionConfig> {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const uaKey = prefs.userAgent?.trim() || "";

  // 1. Raycast encrypted LocalStorage
  const localBundle = await readLocalSessionBundle();
  if (localBundle && localBundle.cookies.length > 0) {
    const fp = sha256(`local:${localBundle.cookies.map((c) => `${c.name}=${c.value}`).join(";")}:${uaKey}`);
    return {
      cookies: localBundle.cookies,
      source: "local_storage",
      account: localBundle.account,
      fingerprint: fp,
    };
  }

  // 2. Encrypted `sessionCookies` password preference
  const prefRaw = prefs.sessionCookies?.trim();
  if (prefRaw) {
    try {
      const cookies = parseCookiesAny(prefRaw);
      if (cookies.length > 0) {
        const fp = sha256(`pref:${prefRaw}:${uaKey}`);
        return {
          cookies,
          source: "preference",
          fingerprint: fp,
        };
      }
      return {
        cookies: [],
        source: "none",
        fingerprint: sha256(`anon:pref-empty:${uaKey}`),
        warning:
          "Session Cookies preference could not be parsed into Reddit cookies. Paste a Cookie header, Cookie-Editor JSON, Netscape cookies.txt, or token_v2 value.",
      };
    } catch (err) {
      return {
        cookies: [],
        source: "none",
        fingerprint: sha256(`anon:pref-err:${uaKey}`),
        warning: err instanceof Error ? err.message : "Could not parse Session Cookies preference.",
      };
    }
  }

  // 3. Optional user-selected `cookieFilePath` preference
  const rawFilePath = prefs.cookieFilePath?.trim();
  if (rawFilePath) {
    const resolvedPath = path.resolve(expandHomeDir(rawFilePath));
    try {
      const stat = await fs.stat(resolvedPath);
      if (!stat.isFile()) {
        return {
          cookies: [],
          source: "none",
          fingerprint: sha256(`anon:file-not-file:${resolvedPath}:${uaKey}`),
          warning: "Configured Cookie File Path does not point to a readable file.",
        };
      }
      if (stat.size > MAX_COOKIE_FILE_BYTES) {
        return {
          cookies: [],
          source: "none",
          fingerprint: sha256(`anon:file-too-large:${resolvedPath}:${uaKey}`),
          warning: "Configured Cookie File exceeds the 512 KB size limit.",
        };
      }
      const content = await fs.readFile(resolvedPath, "utf8");
      const cookies = parseCookiesAny(content);
      if (cookies.length > 0) {
        let account: StoredAccountMeta | undefined;
        if (content.trim().startsWith("{")) {
          try {
            const parsedObj = JSON.parse(content) as Record<string, unknown>;
            account = validateAccountMetaForCookies(parsedObj.account, cookies);
          } catch {
            // Non-bundle JSON object; ignore account metadata.
          }
        }
        const fp = sha256(`file:${resolvedPath}:${stat.mtimeMs}:${content}:${uaKey}`);
        return {
          cookies,
          source: "cookie_file",
          account,
          fingerprint: fp,
        };
      }
      return {
        cookies: [],
        source: "none",
        fingerprint: sha256(`anon:file-empty:${resolvedPath}:${stat.mtimeMs}:${uaKey}`),
        warning: "Cookie file was read, but no Reddit cookies were found inside it.",
      };
    } catch (err) {
      return {
        cookies: [],
        source: "none",
        fingerprint: sha256(`anon:file-err:${resolvedPath}:${uaKey}`),
        warning: `Could not read cookie file: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // 4. Anonymous browsing
  return {
    cookies: [],
    source: "none",
    fingerprint: sha256(`anon:${uaKey}`),
  };
}
