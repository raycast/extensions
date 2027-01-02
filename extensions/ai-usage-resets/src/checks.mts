import { providers, shouldQuery, shouldRefresh, type Options, type State } from "./model.mts";
import { refreshSources } from "./reader.mts";

export const modeKey = "show-end-times.v1";
const cacheKey = "provider-windows.v2";
const busyKey = "read-start.v2";
const lease = 24_000;

interface Store {
  allItems(): Promise<Record<string, unknown>>;
  setItem(key: string, value: string | number): Promise<void>;
  removeItem(key: string): Promise<void>;
}

type Result = { state: State; outcome: "busy" | "cached" | "disabled" | "failed" | "updated" };

export function stateFrom(raw: unknown): State {
  if (typeof raw === "string") {
    try {
      const state = JSON.parse(raw);
      if (state && typeof state === "object" && !Array.isArray(state)) return state;
    } catch {
      // Ignore an unreadable cache. The next check repopulates it.
    }
  }
  return {};
}

export async function loadReadings(
  p: Options,
  store: Store,
  force: boolean,
  showCache?: (data: State, ends: boolean) => void,
  read = refreshSources,
): Promise<Result> {
  let items = await store.allItems();
  let old = stateFrom(items[cacheKey]);
  showCache?.(old, items[modeKey] === true);
  const enabled = providers.filter((key) => shouldQuery(p, key));
  // The widget and command can run in separate processes. Wait for an existing
  // check on startup, but tell the user about a busy manual request immediately.
  const start = Date.now();
  const lock = Number(items[busyKey]);
  if (lock > 0 && lock <= start && start - lock < lease) {
    if (force) return { state: old, outcome: "busy" };
    while (Number(items[busyKey]) === lock && Date.now() - lock < lease) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      items = await store.allItems();
    }
    return { state: stateFrom(items[cacheKey]), outcome: "cached" };
  }
  if (!enabled.length) {
    await store.removeItem(cacheKey);
    return { state: {}, outcome: "disabled" };
  }
  // Switching off a provider must remove it even if the others are fresh.
  if (providers.some((key) => !enabled.includes(key) && old[key])) {
    old = Object.fromEntries(enabled.map((key) => [key, old[key]]));
    await store.setItem(cacheKey, JSON.stringify(old));
  }
  if (!force && !enabled.some((key) => shouldRefresh(old[key], start))) return { state: old, outcome: "cached" };

  await store.setItem(busyKey, start);
  try {
    const state = await read(p, old, force);
    await store.setItem(cacheKey, JSON.stringify(state));
    const complete = enabled.every((key) => state[key]?.snapshot && !state[key]?.issue);
    return { state, outcome: complete ? "updated" : "failed" };
  } finally {
    await store.removeItem(busyKey);
  }
}
