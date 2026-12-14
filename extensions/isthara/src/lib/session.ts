import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

// Raycast's LocalStorage is an encrypted database that only this extension can read.
// The login token is kept there and nowhere else: never in preferences, files, logs or the cache.

const SESSION_KEY = "session";
const DEVICE_KEY = "deviceId";

export type Session = {
  token: string;
  userId: string;
  name?: string;
  mobile?: string;
};

export async function getSession(): Promise<Session | undefined> {
  const raw = await LocalStorage.getItem<string>(SESSION_KEY);
  if (!raw) return undefined;
  try {
    const s = JSON.parse(raw) as Session;
    if (!s.token || !s.userId) throw new Error("incomplete");
    if (isExpired(s.token)) {
      await clearSession();
      return undefined;
    }
    return s;
  } catch {
    await clearSession();
    return undefined;
  }
}

export async function saveSession(s: Session): Promise<void> {
  await LocalStorage.setItem(SESSION_KEY, JSON.stringify(s));
  notify(s);
}

export async function clearSession(): Promise<void> {
  await LocalStorage.removeItem(SESSION_KEY);
  notify(undefined);
}

// Lets the open command react when a request finds the login expired, or the user logs out.
const listeners = new Set<(s: Session | undefined) => void>();
export function onSessionChange(fn: (s: Session | undefined) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notify(s: Session | undefined) {
  for (const fn of listeners) fn(s);
}

/** The mobile number from the extension's preferences, as 10 digits, or undefined if it isn't a valid Indian mobile. */
export function normalizeMobile(raw: string | undefined): string | undefined {
  const m = (raw ?? "").replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(m) ? m : undefined;
}

/** A random ID for this install, sent at login like the website does. Not tied to the Mac's hardware. */
export async function getDeviceId(): Promise<string> {
  const existing = await LocalStorage.getItem<string>(DEVICE_KEY);
  if (existing) return existing;
  const id = randomUUID();
  await LocalStorage.setItem(DEVICE_KEY, id);
  return id;
}

/** Reads the JWT's exp claim without verifying it (only the server can verify). Unknown means not expired. */
function isExpired(token: string): boolean {
  const payload = token.split(".")[1];
  if (!payload) return false;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { exp?: number };
    return typeof claims.exp === "number" && claims.exp * 1000 < Date.now() + 60_000;
  } catch {
    return false;
  }
}
