import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";

/** Item ids: "cmd:<command>", "action:<file action id>", "workflow:<workflow id>". */
export interface HomeState {
  pinned: string[];
  recent: string[];
  onboarded: boolean;
}

const ID = /^(cmd|action|workflow):[A-Za-z0-9_-]{1,60}$/;
const ids = (v: unknown, max: number) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, max) : [];

export const homeSpec: VersionedSpec<HomeState> = {
  key: "home",
  version: 1,
  fallback: () => ({ pinned: [], recent: [], onboarded: false }),
  validate: (d) =>
    isRecord(d) ? { pinned: ids(d.pinned, 30), recent: ids(d.recent, 8), onboarded: d.onboarded === true } : undefined,
};

export function createHomeStore(storage: KeyValueStore) {
  return createVersionedStore(storage, homeSpec);
}

export function togglePinned(s: HomeState, id: string): HomeState {
  return { ...s, pinned: s.pinned.includes(id) ? s.pinned.filter((p) => p !== id) : [...s.pinned, id] };
}

export function pushRecentItem(s: HomeState, id: string): HomeState {
  return { ...s, recent: [id, ...s.recent.filter((r) => r !== id)].slice(0, 8) };
}
