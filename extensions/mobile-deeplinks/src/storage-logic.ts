export interface FavoriteDeeplink {
  id: string;
  label: string;
  url: string;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryDeeplink {
  url: string;
  lastUsedAt: number;
  lastTarget?: string;
}

export type SchemeBundleMap = Record<string, string>;

export const HISTORY_LIMIT = 30;

export function upsertHistoryList(
  items: HistoryDeeplink[],
  url: string,
  lastTarget?: string,
  now = Date.now(),
  limit = HISTORY_LIMIT,
): HistoryDeeplink[] {
  const normalizedUrl = url.trim();
  if (!normalizedUrl) {
    return items;
  }
  const filtered = items.filter((item) => item.url !== normalizedUrl);
  return [
    { url: normalizedUrl, lastUsedAt: now, lastTarget },
    ...filtered,
  ].slice(0, limit);
}

export function removeHistoryItem(
  items: HistoryDeeplink[],
  url: string,
): HistoryDeeplink[] {
  return items.filter((item) => item.url !== url);
}

export function upsertFavoriteList(
  items: FavoriteDeeplink[],
  input: { id?: string; label: string; url: string },
  now = Date.now(),
): FavoriteDeeplink[] {
  const label = input.label.trim();
  const url = input.url.trim();
  if (input.id) {
    const existing = items.find((item) => item.id === input.id);
    if (existing) {
      return items.map((item) =>
        item.id === input.id
          ? {
              ...item,
              label,
              url,
              updatedAt: now,
            }
          : item,
      );
    }
  }

  const byUrl = items.find((item) => item.url === url);
  if (byUrl) {
    return items.map((item) =>
      item.id === byUrl.id
        ? {
            ...item,
            label,
            url,
            updatedAt: now,
          }
        : item,
    );
  }

  const id = input.id ?? `fav-${now}-${Math.random().toString(36).slice(2, 8)}`;
  return [
    {
      id,
      label,
      url,
      createdAt: now,
      updatedAt: now,
    },
    ...items,
  ];
}

export function deleteFavoriteFromList(
  items: FavoriteDeeplink[],
  id: string,
): FavoriteDeeplink[] {
  return items.filter((item) => item.id !== id);
}

export function normalizeSchemeKey(scheme: string): string {
  return scheme
    .trim()
    .toLowerCase()
    .replace(/:\/\/$/, "");
}

export function createAsyncQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<void> = Promise.resolve();

  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

export function createSerializedUpdater<T>(
  read: () => Promise<T>,
  defaultWrite: (next: T) => Promise<void>,
): (
  updater: (current: T) => T,
  write?: (next: T) => Promise<void>,
) => Promise<T> {
  const enqueue = createAsyncQueue();

  return (
    updater: (current: T) => T,
    write: (next: T) => Promise<void> = defaultWrite,
  ): Promise<T> =>
    enqueue(async () => {
      const current = await read();
      const next = updater(current);
      await write(next);
      return next;
    });
}
