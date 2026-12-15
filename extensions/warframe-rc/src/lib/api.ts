import { getPreferenceValues } from "@raycast/api";
import type { ArchonHunt, Fissure, Invasion, OpenWorldCycle, Platform, Sortie, WarframeItem } from "../types";

export const API_BASE = "https://api.warframestat.us";

interface Preferences {
  platform: Platform;
}

export function getPlatform(): Platform {
  const { platform } = getPreferenceValues<Preferences>();
  return platform || "pc";
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Warframe API error ${response.status} for ${path}`);
  }

  return (await response.json()) as T;
}

export function itemSearchUrl(query: string): string {
  return `${API_BASE}/items/search/${encodeURIComponent(query)}`;
}

export function itemDetailUrl(name: string): string {
  return `${API_BASE}/items/${encodeURIComponent(name)}`;
}

export function fissuresUrl(platform = getPlatform()): string {
  return `${API_BASE}/${platform}/fissures`;
}

export async function searchItems(query: string): Promise<WarframeItem[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  return getJson<WarframeItem[]>(`/items/search/${encodeURIComponent(trimmed)}`);
}

export async function getItem(name: string): Promise<WarframeItem> {
  return getJson<WarframeItem>(`/items/${encodeURIComponent(name)}`);
}

export async function getFissures(platform = getPlatform()): Promise<Fissure[]> {
  return getJson<Fissure[]>(`/${platform}/fissures`);
}

export async function getSortie(platform = getPlatform()): Promise<Sortie> {
  return getJson<Sortie>(`/${platform}/sortie`);
}

export async function getArchonHunt(platform = getPlatform()): Promise<ArchonHunt> {
  return getJson<ArchonHunt>(`/${platform}/archonHunt`);
}

export async function getInvasions(platform = getPlatform()): Promise<Invasion[]> {
  return getJson<Invasion[]>(`/${platform}/invasions`);
}

export async function getCetusCycle(platform = getPlatform()): Promise<OpenWorldCycle> {
  return getJson<OpenWorldCycle>(`/${platform}/cetusCycle`);
}

export async function getVallisCycle(platform = getPlatform()): Promise<OpenWorldCycle> {
  return getJson<OpenWorldCycle>(`/${platform}/vallisCycle`);
}

export async function getCambionCycle(platform = getPlatform()): Promise<OpenWorldCycle> {
  return getJson<OpenWorldCycle>(`/${platform}/cambionCycle`);
}

export async function getWorldState(platform = getPlatform()) {
  const [sortie, archonHunt, invasions, cetus, vallis, cambion] = await Promise.all([
    getSortie(platform),
    getArchonHunt(platform),
    getInvasions(platform),
    getCetusCycle(platform),
    getVallisCycle(platform),
    getCambionCycle(platform),
  ]);

  return { sortie, archonHunt, invasions, cetus, vallis, cambion };
}
