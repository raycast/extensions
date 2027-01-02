import { Cache } from "@raycast/api";
import type { KlackState } from "./types";

const STATE_KEY = "klack.state.v1";
const APP_PATH_KEY = "klack.app-path.v1";

const cache = new Cache();

export function readCachedState(): KlackState | undefined {
  const raw = cache.get(STATE_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as KlackState;
  } catch {
    return undefined;
  }
}

export function writeCachedState(patch: Partial<KlackState>) {
  const prev = readCachedState();
  const next = { enabled: false, sleeping: false, switch: "None", volume: 60, ...prev, ...patch };
  cache.set(STATE_KEY, JSON.stringify(next));
}

export function readCachedAppPath(): string | undefined {
  return cache.get(APP_PATH_KEY);
}

export function writeCachedAppPath(path: string) {
  cache.set(APP_PATH_KEY, path);
}
