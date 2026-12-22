import { LocalStorage } from "@raycast/api";
import { applyPortRemaps, type PortRemap } from "./core/matching";
import type { Device, Preset } from "./core/model";
import { migrateStore, type Store } from "./core/storage";
import { upsertById } from "./core/transfer";

/**
 * The single LocalStorage key the whole store lives under. One key keeps the read/write atomic
 * from the caller's point of view — every mutation rewrites the entire envelope — so devices and
 * presets can never drift out of sync with the schema version that gates their migration.
 */
const STORAGE_KEY = "store";

/** The shape used when nothing has been saved yet. Matches `Store` so no migration is needed. */
function emptyStore(): Store {
  return { schemaVersion: 1, devices: [], presets: [] };
}

/**
 * Reads the store from LocalStorage. An absent key means a first run, so a fresh empty store is
 * returned rather than throwing. Anything present is parsed and run through core `migrateStore`,
 * which is the only place that understands versions — this wrapper stays free of schema logic.
 */
export async function loadStore(): Promise<Store> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (raw === undefined) {
    return emptyStore();
  }
  return migrateStore(JSON.parse(raw));
}

/**
 * Just the saved devices. A named loader (rather than an inline closure) gives every
 * `useCachedPromise` caller the same cache entry, so a form pushed mid-load still sees devices.
 */
export async function loadDevices(): Promise<Device[]> {
  return (await loadStore()).devices;
}

/** Writes the whole store back under the single key. Callers mutate a loaded store, then save it. */
export async function saveStore(store: Store): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

/**
 * Inserts or replaces a device by id, then persists the whole store. Load-mutate-save keeps the
 * schema version intact and avoids a separate per-entity key that could fall out of sync.
 */
export async function upsertDevice(device: Device): Promise<void> {
  const store = await loadStore();
  await saveStore({ ...store, devices: upsertById(store.devices, device) });
}

/** Removes a device by id and persists. A missing id is a no-op save, which is harmless. */
export async function deleteDevice(id: string): Promise<void> {
  const store = await loadStore();
  await saveStore({ ...store, devices: store.devices.filter((device) => device.id !== id) });
}

/** Inserts or replaces a preset by id, then persists the whole store. */
export async function upsertPreset(preset: Preset): Promise<void> {
  const store = await loadStore();
  await saveStore({ ...store, presets: upsertById(store.presets, preset) });
}

/**
 * Saves the new ids of ports CoreMIDI renumbered, so later sends match them by id. Called after a
 * send, where it must never turn a successful send into a failure, so any storage error is
 * swallowed: the next send simply finds the port by name again.
 */
export async function savePortRemaps(remaps: PortRemap[]): Promise<void> {
  if (remaps.length === 0) return;
  try {
    const store = await loadStore();
    await saveStore({ ...store, devices: applyPortRemaps(store.devices, remaps) });
  } catch {
    // Best effort, see above.
  }
}

/** Removes a preset by id and persists. */
export async function deletePreset(id: string): Promise<void> {
  const store = await loadStore();
  await saveStore({ ...store, presets: store.presets.filter((preset) => preset.id !== id) });
}
