import { parseFileTypeFilter } from "./config";
import { FileTypeFilter } from "./protocol";

export const MAX_RECENT_SEARCHES = 8;
export const DEFAULT_RECENT_SEARCHES_KEY = "lokii-recent-searches";

export interface RecentSearchEntry {
  readonly rawQuery: string;
  readonly fileType: FileTypeFilter;
}

export interface KeyValueStorage {
  getItem(key: string): Promise<string | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

function entryKey(entry: RecentSearchEntry): string {
  return `${entry.fileType}\0${entry.rawQuery}`;
}

function normalizeEntry(input: unknown): RecentSearchEntry | undefined {
  if (typeof input === "string") {
    const trimmed = input.trim();
    return trimmed.length > 0
      ? { rawQuery: trimmed, fileType: "all" }
      : undefined;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return undefined;
  }
  const candidate = input as { rawQuery?: unknown; fileType?: unknown };
  const rawQuery =
    typeof candidate.rawQuery === "string" ? candidate.rawQuery.trim() : "";
  const fileType =
    typeof candidate.fileType === "string"
      ? (parseFileTypeFilter(candidate.fileType) ?? "all")
      : "all";
  if (rawQuery.length === 0 && fileType === "all") {
    return undefined;
  }
  return { rawQuery, fileType };
}

function parseStoredSearches(
  raw: string | undefined,
  maxItems: number,
): RecentSearchEntry[] {
  if (!raw || maxItems <= 0) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const seen = new Set<string>();
    const result: RecentSearchEntry[] = [];
    for (const item of parsed) {
      const normalized = normalizeEntry(item);
      if (!normalized) {
        continue;
      }
      const key = entryKey(normalized);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      result.push(normalized);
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
  private items: readonly RecentSearchEntry[] = [];
  private loaded = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<
    (items: readonly RecentSearchEntry[]) => void
  >();

  constructor(
    storage: KeyValueStorage,
    options: { key?: string; maxItems?: number } = {},
  ) {
    this.storage = storage;
    this.key = options.key ?? DEFAULT_RECENT_SEARCHES_KEY;
    this.maxItems = Math.max(0, options.maxItems ?? MAX_RECENT_SEARCHES);
  }

  getSnapshot(): readonly RecentSearchEntry[] {
    return this.items;
  }

  subscribe(
    listener: (items: readonly RecentSearchEntry[]) => void,
  ): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  load(): Promise<readonly RecentSearchEntry[]> {
    return this.enqueue(async () => {
      const didLoad = await this.ensureLoaded();
      if (didLoad) {
        this.emit();
      }
      return this.items;
    });
  }

  commit(entry: RecentSearchEntry): Promise<readonly RecentSearchEntry[]> {
    return this.enqueue(async () => {
      const didLoad = await this.ensureLoaded();
      const normalized = normalizeEntry(entry);
      if (!normalized || this.maxItems <= 0) {
        if (didLoad) {
          this.emit();
        }
        return this.items;
      }
      const targetKey = entryKey(normalized);
      const next = [
        normalized,
        ...this.items.filter((item) => entryKey(item) !== targetKey),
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

  remove(entry: RecentSearchEntry): Promise<readonly RecentSearchEntry[]> {
    return this.enqueue(async () => {
      const didLoad = await this.ensureLoaded();
      const normalized = normalizeEntry(entry);
      if (!normalized) {
        if (didLoad) {
          this.emit();
        }
        return this.items;
      }
      const targetKey = entryKey(normalized);
      const next = this.items.filter((item) => entryKey(item) !== targetKey);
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

  clear(): Promise<readonly RecentSearchEntry[]> {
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
