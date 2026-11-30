import { createDefaultConfig } from "./defaults";
import { PersistenceError } from "./errors";
import { CONFIG_STORAGE_KEY, LEGACY_CONFIG_STORAGE_KEY, type LoadResult, type PasswordConfig } from "./types";
import { parseStoredConfig, serializeConfig, validateConfig } from "./validate";

export type StorageLike = {
  getItem: (key: string) => Promise<unknown>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type Scheduler = {
  set: (callback: () => void, delayMs: number) => unknown;
  clear: (timer: unknown) => void;
};

type WriteJob = {
  config: PasswordConfig;
  started: boolean;
  cancelled: boolean;
  generation: number;
};

export type ConfigStore = {
  load: () => Promise<LoadResult>;
  schedule: (config: PasswordConfig) => void;
  cancelPending: () => void;
  flush: () => Promise<void>;
  reset: () => Promise<void>;
};

const defaultScheduler: Scheduler = {
  set: (callback, delayMs) => setTimeout(callback, delayMs),
  clear: (timer) => {
    clearTimeout(timer as ReturnType<typeof setTimeout>);
  },
};

export function createConfigStore(
  storage: StorageLike,
  options?: { debounceMs?: number; scheduler?: Scheduler },
): ConfigStore {
  const debounceMs = options?.debounceMs ?? 200;
  const scheduler = options?.scheduler ?? defaultScheduler;
  const jobs = new Set<WriteJob>();
  let timer: unknown = null;
  let pending: WriteJob | null = null;
  let failed: WriteJob | null = null;
  let generation = 0;
  let tail: Promise<void> = Promise.resolve();

  const clearTimer = (): void => {
    if (timer !== null) {
      scheduler.clear(timer);
      timer = null;
    }
  };

  const enqueue = (job: WriteJob): Promise<void> => {
    if (pending === job) {
      pending = null;
    }
    jobs.add(job);
    const run = tail.then(async () => {
      job.started = true;
      if (job.cancelled) {
        return;
      }
      const validated = validateConfig(job.config);
      if (!validated.ok || job.cancelled) {
        return;
      }
      try {
        await storage.setItem(CONFIG_STORAGE_KEY, serializeConfig(validated.config));
        if (failed === job) {
          failed = null;
        }
      } catch {
        if (job.generation === generation && !job.cancelled) {
          failed = job;
        }
        throw new PersistenceError();
      }
    });
    tail = run.then(
      () => {
        jobs.delete(job);
      },
      () => {
        jobs.delete(job);
      },
    );
    return run;
  };

  return {
    async load(): Promise<LoadResult> {
      let current: unknown;
      try {
        current = await storage.getItem(CONFIG_STORAGE_KEY);
      } catch {
        return { status: "corrupt" };
      }

      if (current !== undefined && current !== null) {
        const parsed = parseStoredConfig(current);
        if (parsed.status !== "legacy") {
          return parsed;
        }
        try {
          await storage.setItem(CONFIG_STORAGE_KEY, serializeConfig(parsed.config));
        } catch {
          return { status: "valid", config: parsed.config };
        }
        return { status: "valid", config: parsed.config };
      }

      let legacy: unknown;
      try {
        legacy = await storage.getItem(LEGACY_CONFIG_STORAGE_KEY);
      } catch {
        return { status: "corrupt" };
      }
      const parsed = parseStoredConfig(legacy);
      if (parsed.status !== "legacy") {
        return parsed;
      }
      try {
        await storage.setItem(CONFIG_STORAGE_KEY, serializeConfig(parsed.config));
      } catch {
        return { status: "valid", config: parsed.config };
      }
      try {
        await storage.removeItem(LEGACY_CONFIG_STORAGE_KEY);
      } catch {
        return { status: "valid", config: parsed.config };
      }
      return { status: "valid", config: parsed.config };
    },

    schedule(config: PasswordConfig): void {
      const validated = validateConfig(config);
      if (!validated.ok) {
        return;
      }
      clearTimer();
      generation += 1;
      failed = null;
      if (pending && !pending.started) {
        pending.cancelled = true;
        jobs.delete(pending);
      }
      const job: WriteJob = { config: validated.config, started: false, cancelled: false, generation };
      pending = job;
      jobs.add(job);
      timer = scheduler.set(() => {
        timer = null;
        if (pending !== job || job.cancelled) {
          return;
        }
        void enqueue(job).catch(() => undefined);
      }, debounceMs);
    },

    cancelPending(): void {
      clearTimer();
      if (pending && !pending.started) {
        pending.cancelled = true;
        jobs.delete(pending);
        pending = null;
      }
    },

    async flush(): Promise<void> {
      if (timer !== null && pending && !pending.cancelled) {
        clearTimer();
        await enqueue(pending);
      } else {
        await tail;
      }
      if (failed && failed.generation === generation && !failed.cancelled) {
        const job = failed;
        failed = null;
        await enqueue(job);
      }
    },

    async reset(): Promise<void> {
      clearTimer();
      generation += 1;
      failed = null;
      for (const job of jobs) {
        if (!job.started) {
          job.cancelled = true;
          jobs.delete(job);
        }
      }
      pending = null;
      await tail;
      const job: WriteJob = { config: createDefaultConfig(), started: false, cancelled: false, generation };
      await enqueue(job);
    },
  };
}
