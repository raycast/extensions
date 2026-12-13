import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

type Store = {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  withLock<T>(operation: () => T): Promise<T>;
};

export type WidgetSnapshot<T> = {
  date: string;
  value?: T;
  expiresAt: number;
  revision: string;
  pending?: { id: string; until: number };
  error?: string;
};

/** Per-key files avoid the API Cache's per-worker journal; all workers see current state. */
export class WidgetDiskStore implements Store {
  private directory: string;

  constructor(supportPath: string) {
    this.directory = join(supportPath, "shape-widget-freshness-v3");
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
  }

  private path(key: string) {
    return join(
      this.directory,
      `${createHash("sha256").update(key).digest("hex")}.json`,
    );
  }

  get(key: string): string | undefined {
    try {
      return readFileSync(this.path(key), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }

  set(key: string, value: string) {
    const destination = this.path(key);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    writeFileSync(temporary, value, { mode: 0o600 });
    renameSync(temporary, destination);
  }

  async withLock<T>(operation: () => T): Promise<T> {
    const lock = join(this.directory, "lock");
    const started = Date.now();
    for (;;) {
      try {
        mkdirSync(lock, { mode: 0o700 });
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        // Critical sections contain synchronous local file I/O only. A lock this
        // old belongs to a worker the host stopped before it could release it.
        try {
          if (Date.now() - statSync(lock).mtimeMs > 5_000) rmdirSync(lock);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        if (Date.now() - started > 6_000)
          throw new Error("Widget cache is busy. Try again shortly.");
        await delay(25);
      }
    }
    try {
      return operation();
    } finally {
      rmdirSync(lock);
    }
  }
}

/** Shares recent results and in-flight requests across command/widget workers. */
export class WidgetCache {
  private store: Store;
  private now: () => number;
  private connection: string;

  constructor(store: Store, connection: string, now = Date.now) {
    this.store = store;
    this.now = now;
    this.connection = connection;
  }

  peek<T>(key: string, date: string): WidgetSnapshot<T> | undefined {
    const raw = this.store.get(`connection:${this.connection}:data:${key}`);
    if (!raw) return undefined;
    try {
      const saved = JSON.parse(raw) as WidgetSnapshot<T>;
      return saved.date === date ? saved : undefined;
    } catch {
      return undefined;
    }
  }

  /** A fresh foreground result supersedes any older widget request. */
  async publish<T>(key: string, date: string, value: T, ttlMs: number) {
    await this.store.withLock(() => this.write(key, date, value, ttlMs));
  }

  private write<T>(key: string, date: string, value: T, ttlMs: number) {
    this.store.set(
      `connection:${this.connection}:data:${key}`,
      JSON.stringify({
        date,
        value,
        expiresAt: this.now() + ttlMs,
        revision: randomUUID(),
      } satisfies WidgetSnapshot<T>),
    );
  }

  async get<T>({
    key,
    date,
    ttlMs,
    load,
    force = false,
  }: {
    key: string;
    date: string;
    ttlMs: number;
    load: () => Promise<T>;
    force?: boolean;
  }): Promise<T> {
    const reservation = await this.store.withLock(() => {
      const saved = this.peek<T>(key, date);
      if (!force && saved?.value !== undefined && saved.expiresAt > this.now())
        return { cached: true as const, value: saved.value };
      if (saved?.pending && saved.pending.until > this.now())
        return { cached: false as const, join: true, id: saved.pending.id };
      const id = randomUUID();
      this.store.set(
        `connection:${this.connection}:data:${key}`,
        JSON.stringify({
          ...saved,
          date,
          expiresAt: saved?.expiresAt ?? 0,
          revision: saved?.revision ?? randomUUID(),
          error: undefined,
          pending: { id, until: this.now() + 30_000 },
        } satisfies WidgetSnapshot<T>),
      );
      return { cached: false as const, join: false, id };
    });
    if (reservation.cached) return reservation.value;
    if (reservation.join) {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        await delay(50);
        const saved = this.peek<T>(key, date);
        if (saved?.pending?.id === reservation.id) continue;
        if (saved?.error) throw new Error(saved.error);
        if (saved?.value !== undefined) return saved.value;
        break;
      }
      throw new Error("Refresh is already in progress. Try again shortly.");
    }
    try {
      const value = await load();
      return await this.store.withLock(() => {
        const saved = this.peek<T>(key, date);
        // A foreground command or newer request has already replaced this one.
        if (saved?.pending?.id !== reservation.id) return saved?.value ?? value;
        this.write(key, date, value, ttlMs);
        return value;
      });
    } catch (error) {
      const newer = await this.store.withLock(() => {
        const saved = this.peek<T>(key, date);
        if (saved?.pending?.id !== reservation.id) return saved;
        this.store.set(
          `connection:${this.connection}:data:${key}`,
          JSON.stringify({
            ...saved,
            date,
            expiresAt: 0,
            pending: undefined,
            revision: saved.revision,
            error: error instanceof Error ? error.message : "Could not refresh",
          } satisfies WidgetSnapshot<T>),
        );
        return undefined;
      });
      if (newer?.value !== undefined) return newer.value;
      throw error;
    }
  }
}
