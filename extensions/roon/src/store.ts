import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment, LocalStorage } from "@raycast/api";
import { type Holder, type Store, type Turn, TURN_TTL } from "./roon";
import type { LastSeen, RecentZone, SavedZone } from "./view";

const KEY = "roon-state";
const LAST_KEY = "last-seen";

const read = async (key: string) => JSON.parse((await LocalStorage.getItem<string>(key)) ?? "null");

export const store: Store = {
  load: async () => (await read(KEY)) ?? {},
  save: (state) => void LocalStorage.setItem(KEY, JSON.stringify(state)),
};

export const loadLast = async (): Promise<LastSeen | undefined> => (await read(LAST_KEY)) ?? undefined;
export const saveLast = (last: LastSeen) => void LocalStorage.setItem(LAST_KEY, JSON.stringify(last));

const ZONE_KEY = "zone";

const readZone = async (key: string): Promise<RecentZone | undefined> => {
  const value = await LocalStorage.getItem<string>(key);
  if (!value) return undefined;
  // Earlier versions saved only the name.
  return value.startsWith("{") ? JSON.parse(value) : { name: value };
};

// The zone chosen in Select Zone.
export const loadZone = (): Promise<SavedZone | undefined> => readZone(ZONE_KEY);
export const saveZone = (zone: SavedZone | undefined) =>
  LocalStorage.setItem(ZONE_KEY, zone ? JSON.stringify(zone) : "");

const RECENT_KEY = "recent-zone";
export const loadRecent = () => readZone(RECENT_KEY);
export const saveRecent = (zone: RecentZone) => LocalStorage.setItem(RECENT_KEY, JSON.stringify(zone));

const ALBUM_VIEW_KEY = "album-view";
export const loadHasCovers = async () => (await LocalStorage.getItem<string>(ALBUM_VIEW_KEY)) === "covers";
export const saveHasCovers = (hasCovers: boolean) =>
  LocalStorage.setItem(ALBUM_VIEW_KEY, hasCovers ? "covers" : "list");

const TURN_FILE = join(environment.supportPath, "turn.json");

// A file, because it has to be read and written at once. An entry expires, since Raycast may end a command any time.
export const turn: Turn = {
  holder: () => {
    try {
      const { at, ...holder }: Holder & { at: number } = JSON.parse(readFileSync(TURN_FILE, "utf8"));
      return Date.now() - at < TURN_TTL ? holder : undefined;
    } catch {
      return undefined;
    }
  },
  hold: (holder) => {
    mkdirSync(environment.supportPath, { recursive: true });
    writeFileSync(TURN_FILE, JSON.stringify({ ...holder, at: Date.now() }));
  },
  release: (id) => {
    if (turn.holder()?.id === id) rmSync(TURN_FILE, { force: true });
  },
};

const PRESS_FILE = join(environment.supportPath, "press");

// Marks this press of a Quicklink as the last one. Returns whether it still is.
export function press(): () => boolean {
  const id = randomUUID();
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileSync(PRESS_FILE, id);
  return () => readFileSync(PRESS_FILE, "utf8") === id;
}
