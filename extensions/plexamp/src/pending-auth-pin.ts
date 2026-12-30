import type { PlexAuthPin } from "./types";

export const PENDING_AUTH_PIN_KEY = "plexamp-pending-auth-pin";

export interface PinStorage {
  getItem(key: string): Promise<unknown>;
  setItem(key: string, value: string | number | boolean): Promise<void>;
  removeItem(key: string): Promise<void>;
}

function isValidPendingAuthPin(value: unknown): value is PlexAuthPin {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.code === "string" &&
    candidate.code.length > 0 &&
    typeof candidate.authUrl === "string" &&
    candidate.authUrl.length > 0 &&
    (candidate.expiresIn === undefined || typeof candidate.expiresIn === "number") &&
    (candidate.expiresAt === undefined || typeof candidate.expiresAt === "number")
  );
}

export function isPendingAuthPinExpired(pin: PlexAuthPin, now = Date.now()): boolean {
  return pin.expiresAt !== undefined && now >= pin.expiresAt;
}

export async function readPendingAuthPin(storage: PinStorage, now = Date.now()): Promise<PlexAuthPin | undefined> {
  const raw = await storage.getItem(PENDING_AUTH_PIN_KEY);
  if (typeof raw !== "string" || !raw) {
    return undefined;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPendingAuthPin(parsed) || isPendingAuthPinExpired(parsed, now)) {
      await storage.removeItem(PENDING_AUTH_PIN_KEY);
      return undefined;
    }

    return parsed;
  } catch {
    await storage.removeItem(PENDING_AUTH_PIN_KEY);
    return undefined;
  }
}

export async function writePendingAuthPin(storage: PinStorage, pin: PlexAuthPin): Promise<void> {
  await storage.setItem(PENDING_AUTH_PIN_KEY, JSON.stringify(pin));
}

export async function removePendingAuthPin(storage: PinStorage): Promise<void> {
  await storage.removeItem(PENDING_AUTH_PIN_KEY);
}
