import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { environment, LocalStorage } from "@raycast/api";
import { type Holder, type Store, type Turn, TURN_TTL } from "./roon";
import type { LastSeen } from "./view";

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

// The zone chosen in Select Zone. Zone ids change when outputs are grouped, so the name is kept.
export const loadZone = async () => (await LocalStorage.getItem<string>(ZONE_KEY)) || undefined;
export const saveZone = (name: string | undefined) => LocalStorage.setItem(ZONE_KEY, name ?? "");

// The zone that was in use last. In Automatic mode it stays the current one after its music has been paused.
const RECENT_KEY = "recent-zone";
export const loadRecent = async () => (await LocalStorage.getItem<string>(RECENT_KEY)) || undefined;
export const saveRecent = (name: string) => LocalStorage.setItem(RECENT_KEY, name);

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
