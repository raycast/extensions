import { LocalStorage } from "@raycast/api";

export type FavoriteGroup = {
  id: string;
  name: string;
  icon?: string; // emoji, e.g. "⭐", "🏠"
  stationIds: string[];
  createdAt: string;
  updatedAt: string;
};

type FavoritesNetwork = {
  groups: FavoriteGroup[];
};

type FavoritesStoreV1 = {
  version: 1;
  networks: Record<string, FavoritesNetwork>;
};

const FAVORITES_STORAGE_KEY = "favorites_v1";

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeNetworkId(networkId: string): string {
  return networkId.trim();
}

function normalizeName(name: string): string {
  return name.trim();
}

function normalizeStationId(stationId: string): string {
  return stationId.trim();
}

function emptyStore(): FavoritesStoreV1 {
  return { version: 1, networks: {} };
}

async function loadStore(): Promise<FavoritesStoreV1> {
  const raw = await LocalStorage.getItem<string>(FAVORITES_STORAGE_KEY);
  if (!raw) return emptyStore();

  try {
    const parsed = JSON.parse(raw) as Partial<FavoritesStoreV1> | null;
    if (!parsed || parsed.version !== 1 || typeof parsed.networks !== "object" || parsed.networks === null) {
      return emptyStore();
    }
    return parsed as FavoritesStoreV1;
  } catch {
    return emptyStore();
  }
}

async function saveStore(store: FavoritesStoreV1): Promise<void> {
  await LocalStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(store));
}

function ensureNetwork(store: FavoritesStoreV1, networkId: string): FavoritesNetwork {
  const id = normalizeNetworkId(networkId);
  if (!store.networks[id]) store.networks[id] = { groups: [] };
  return store.networks[id];
}

/** The groups of a network. Reading never writes to storage (widgets read on every run). */
export async function listFavoriteGroups(networkId: string): Promise<FavoriteGroup[]> {
  const store = await loadStore();
  const groups = store.networks[normalizeNetworkId(networkId)]?.groups ?? [];
  return groups.map((group) => (group.icon?.trim() ? group : { ...group, icon: "⭐" }));
}

export async function createFavoriteGroup(
  networkId: string,
  name: string,
  icon: string = "⭐",
): Promise<FavoriteGroup> {
  const groupName = normalizeName(name);
  if (!groupName) throw new Error("Group name cannot be empty.");

  const store = await loadStore();
  const net = ensureNetwork(store, networkId);

  const group: FavoriteGroup = {
    id: makeId(),
    name: groupName,
    icon: icon?.trim() ? icon : "⭐",
    stationIds: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  net.groups = [group, ...net.groups];
  await saveStore(store);
  return group;
}

export async function updateFavoriteGroup(
  networkId: string,
  groupId: string,
  updates: { name?: string; icon?: string },
): Promise<void> {
  const store = await loadStore();
  const net = ensureNetwork(store, networkId);
  const idx = net.groups.findIndex((g) => g.id === groupId);
  if (idx < 0) throw new Error("Group not found.");

  const current = net.groups[idx];
  const nextName = updates.name !== undefined ? normalizeName(updates.name) : current.name;
  if (!nextName) throw new Error("Group name cannot be empty.");

  net.groups[idx] = {
    ...current,
    name: nextName,
    icon: updates.icon !== undefined ? (updates.icon?.trim() ? updates.icon : "⭐") : current.icon,
    updatedAt: nowIso(),
  };
  await saveStore(store);
}

export async function deleteFavoriteGroup(networkId: string, groupId: string): Promise<void> {
  const store = await loadStore();
  const net = ensureNetwork(store, networkId);
  net.groups = net.groups.filter((g) => g.id !== groupId);
  await saveStore(store);
}

export async function addStationToGroup(networkId: string, groupId: string, stationId: string): Promise<void> {
  const sid = normalizeStationId(stationId);
  if (!sid) throw new Error("Invalid station id.");

  const store = await loadStore();
  const net = ensureNetwork(store, networkId);
  const idx = net.groups.findIndex((g) => g.id === groupId);
  if (idx < 0) throw new Error("Group not found.");

  const group = net.groups[idx];
  if (group.stationIds.includes(sid)) return;

  net.groups[idx] = { ...group, stationIds: [sid, ...group.stationIds], updatedAt: nowIso() };
  await saveStore(store);
}

export async function removeStationFromGroup(networkId: string, groupId: string, stationId: string): Promise<void> {
  const sid = normalizeStationId(stationId);
  if (!sid) return;

  const store = await loadStore();
  const net = ensureNetwork(store, networkId);
  const idx = net.groups.findIndex((g) => g.id === groupId);
  if (idx < 0) return;

  const group = net.groups[idx];
  if (!group.stationIds.includes(sid)) return;

  net.groups[idx] = { ...group, stationIds: group.stationIds.filter((x) => x !== sid), updatedAt: nowIso() };
  await saveStore(store);
}

export function getGroupsContainingStation(groups: FavoriteGroup[], stationId: string): FavoriteGroup[] {
  const sid = normalizeStationId(stationId);
  if (!sid) return [];
  return groups.filter((g) => g.stationIds.includes(sid));
}
