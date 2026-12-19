import { Cache } from "@raycast/api";
import { fetchMyWorkspaces } from "./api";
import type { Office } from "./config";

const cache = new Cache({ namespace: "busy-offices" });
const OFFICES_KEY = "offices";

/** Offices from the local cache. Empty until `ensureOffices` or `syncOffices` has run once. */
export function getOffices(): Office[] {
  const raw = cache.get(OFFICES_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Office[]) : [];
  } catch {
    return [];
  }
}

/** Fetches your offices from Busy and stores them. */
export async function syncOffices(): Promise<Office[]> {
  const offices = await fetchMyWorkspaces();
  cache.set(OFFICES_KEY, JSON.stringify(offices));
  return offices;
}

/** Forgets the offices, after a login with another account. */
export function clearOffices(): void {
  cache.remove(OFFICES_KEY);
}

/** Cached offices, or a fetch when there are none yet. */
export async function ensureOffices(): Promise<Office[]> {
  const cached = getOffices();
  return cached.length > 0 ? cached : syncOffices();
}

export function officeByName(name: string): Office | undefined {
  const lower = name.toLowerCase();
  return getOffices().find((o) => o.name.toLowerCase() === lower);
}

export function officeById(id: string | number): Office | undefined {
  return getOffices().find((o) => o.id === String(id));
}
