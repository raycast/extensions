import { selectDataVersion } from "./markets";

const TWELVE_HOURS = 12 * 60 * 60 * 1000;
const RETRY_DELAY = 30 * 60 * 1000;

interface Storage {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}

/** All commands share the same disk cache. A short retry window also covers interrupted downloads. */
export function scheduleLoader<T extends { version: number }>(
  storage: Storage,
  key: string,
  bundle: T,
  valid: (value: unknown) => value is T,
  download: () => Promise<unknown>,
) {
  const deadline = key + ":next-check";
  let pending: Promise<T> | undefined;
  function read(): T {
    try {
      const raw = storage.get(key);
      if (raw) {
        const value: unknown = JSON.parse(raw);
        if (valid(value)) return selectDataVersion(value, bundle);
      }
    } catch {
      // Ignore an unreadable cache entry.
    }
    return bundle;
  }

  async function refresh(force: boolean) {
    const previous = read();
    const now = Date.now();
    try {
      const remaining = Number(storage.get(deadline)) - now;
      if (!force && remaining > 0 && remaining <= TWELVE_HOURS) return previous;
      storage.set(deadline, String(now + RETRY_DELAY));
      const value = await download();
      if (!valid(value)) return previous;
      const latest = selectDataVersion(value, previous);
      if (latest !== previous) storage.set(key, JSON.stringify(latest));
      storage.set(deadline, String(now + TWELVE_HOURS));
      return latest;
    } catch {
      return previous;
    }
  }

  return (force = false) => {
    pending ??= refresh(force).finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
