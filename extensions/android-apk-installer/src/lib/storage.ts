import { LocalStorage } from "@raycast/api";
import type { DeviceKind } from "./adb";

export interface SavedDevice {
  id: string;
  name: string;
  host: string;
  port: number;
  mac?: string;
  serial?: string;
  model?: string;
  kind?: DeviceKind;
  /** Connected by cable: `host` holds the USB serial and `port` is unused. */
  usb?: boolean;
  /** Bonjour names, used to find the device again after its IP changes. */
  mdnsNames?: string[];
}

export interface SavedState {
  entries: SavedDevice[];
  defaultId?: string;
}

const DEVICES_KEY = "saved-devices";
const DEFAULT_KEY = "default-entry";

/** What adb calls the device: "host:port" over the network, the serial over USB. */
export function addressOf(entry: Pick<SavedDevice, "host" | "port" | "usb">): string {
  return entry.usb ? entry.host : `${entry.host}:${entry.port}`;
}

export async function loadState(): Promise<SavedState> {
  const [raw, defaultId] = await Promise.all([
    LocalStorage.getItem<string>(DEVICES_KEY),
    LocalStorage.getItem<string>(DEFAULT_KEY),
  ]);
  let entries: SavedDevice[] = [];
  try {
    entries = raw ? (JSON.parse(raw) as SavedDevice[]) : [];
  } catch {
    entries = [];
  }
  return { entries, defaultId: defaultId && entries.some((entry) => entry.id === defaultId) ? defaultId : undefined };
}

/** The device that "Install APK" uses: the default one, or the only one saved. */
export function defaultDevice(state: SavedState): SavedDevice | undefined {
  return (
    state.entries.find((entry) => entry.id === state.defaultId) ??
    (state.entries.length === 1 ? state.entries[0] : undefined)
  );
}

async function saveDevices(entries: SavedDevice[]): Promise<void> {
  await LocalStorage.setItem(DEVICES_KEY, JSON.stringify(entries));
}

function isSameDevice(a: SavedDevice, b: SavedDevice): boolean {
  if (Boolean(a.usb) !== Boolean(b.usb)) return false; // a USB and a Wi-Fi connection are saved separately
  if (a.id === b.id) return true;
  if (a.serial && b.serial) return a.serial === b.serial;
  if (a.mac && b.mac) return a.mac === b.mac;
  return addressOf(a) === addressOf(b);
}

/** Adds the device or updates the saved one it matches. Returns true when it became the default device. */
let writes: Promise<unknown> = Promise.resolve();

/** Runs changes to the saved list one at a time, so overlapping saves don't drop each other's entries. */
function serialized<T>(change: () => Promise<T>): Promise<T> {
  const result = writes.then(change);
  writes = result.catch(() => undefined);
  return result;
}

export function upsertDevice(entry: SavedDevice): Promise<boolean> {
  return serialized(() => upsertNow(entry));
}

async function upsertNow(entry: SavedDevice): Promise<boolean> {
  const { entries, defaultId } = await loadState();
  const index = entries.findIndex((saved) => isSameDevice(saved, entry));
  let isDefault = false;
  if (index >= 0) {
    const previousId = entries[index].id;
    entries[index] = { ...entries[index], ...entry, name: entries[index].name || entry.name };
    if (defaultId === previousId && previousId !== entry.id) await setDefaultDevice(entry.id);
  } else {
    entries.push(entry);
  }
  await saveDevices(entries);
  if (!defaultId) {
    await setDefaultDevice(entry.id);
    isDefault = true;
  }
  return isDefault;
}

export function updateDevice(id: string, changes: Partial<SavedDevice>): Promise<void> {
  return serialized(async () => {
    const { entries } = await loadState();
    await saveDevices(entries.map((entry) => (entry.id === id ? { ...entry, ...changes, id } : entry)));
  });
}

export function removeDevice(id: string): Promise<void> {
  return serialized(async () => {
    const { entries, defaultId } = await loadState();
    await saveDevices(entries.filter((entry) => entry.id !== id));
    if (defaultId === id) await LocalStorage.removeItem(DEFAULT_KEY);
  });
}

export async function setDefaultDevice(id: string): Promise<void> {
  await LocalStorage.setItem(DEFAULT_KEY, id);
}
