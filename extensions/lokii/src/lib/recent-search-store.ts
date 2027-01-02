export const MAX_RECENT_SEARCHES = 8;
export const DEFAULT_RECENT_SEARCHES_KEY = "lokii-recent-searches";

export interface KeyValueStorage {
  getItem(key: string): Promise<string | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

function parseStoredSearches(
  raw: string | undefined,
  maxItems: number,
): string[] {
  if (!raw || maxItems <= 0) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") {
        continue;
      }
      const trimmed = item.trim();
      if (!trimmed || seen.has(trimmed)) {
        continue;
      }
      seen.add(trimmed);
      result.push(trimmed);
      if (result.length >= maxItems) {
        break;
      }
    }
    return result;
  } catch {
    return [];
  }
}

export class RecentSearchStore {
  private readonly storage: KeyValueStorage;
  private readonly key: string;
  private readonly maxItems: number;
  private items: readonly string[] = [];
  private loaded = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<(items: readonly string[]) => void>();

  constructor(
    storage: KeyValueStorage,
    options: { key?: string; maxItems?: number } = {},
  ) {
    this.storage = storage;
    this.key = options.key ?? DEFAULT_RECENT_SEARCHES_KEY;
    this.maxItems = Math.max(0, options.maxItems ?? MAX_RECENT_SEARCHES);
  }

  getSnapshot(): readonly string[] {
    return this.items;
  }

  subscribe(listener: (items: readonly string[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  load(): Promise<readonly string[]> {
    return this.enqueue(async () => {
      const didLoad = await this.ensureLoaded();
      if (didLoad) {
        this.emit();
      }
      return this.items;
    });
  }

  commit(query: string): Promise<readonly string[]> {
    return this.enqueue(async () => {
      const didLoad = await this.ensureLoaded();
      const trimmed = query.trim();
      if (!trimmed || this.maxItems <= 0) {
        if (didLoad) {
          this.emit();
        }
        return this.items;
      }
      const next = [
        trimmed,
        ...this.items.filter((item) => item !== trimmed),
      ].slice(0, this.maxItems);
      try {
        await this.storage.setItem(this.key, JSON.stringify(next));
      } catch (error) {
        if (didLoad) {
          this.emit();
        }
        throw error;
      }
      this.items = next;
      this.emit();
      return this.items;
    });
  }

  remove(query: string): Promise<readonly string[]> {
    return this.enqueue(async () => {
      const didLoad = await this.ensureLoaded();
      const next = this.items.filter((item) => item !== query);
      if (next.length === this.items.length) {
        if (didLoad) {
          this.emit();
        }
        return this.items;
      }
      try {
        await this.storage.setItem(this.key, JSON.stringify(next));
      } catch (error) {
        if (didLoad) {
          this.emit();
        }
        throw error;
      }
      this.items = next;
      this.emit();
      return this.items;
    });
  }

  clear(): Promise<readonly string[]> {
    return this.enqueue(async () => {
      await this.storage.removeItem(this.key);
      this.loaded = true;
      this.items = [];
      this.emit();
      return this.items;
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async ensureLoaded(): Promise<boolean> {
    if (this.loaded) {
      return false;
    }
    const raw = await this.storage.getItem(this.key);
    this.items = parseStoredSearches(raw, this.maxItems);
    this.loaded = true;
    return true;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.items);
    }
  }
}
