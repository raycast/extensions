import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig } from "./defaults";
import { createConfigStore, type Scheduler, type StorageLike } from "./persistence";
import { CONFIG_STORAGE_KEY, LEGACY_CONFIG_STORAGE_KEY, type PasswordConfig, type RandomConfig } from "./types";
import { serializeConfig } from "./validate";

function config(overrides: Partial<RandomConfig> = {}): PasswordConfig {
  const base = createDefaultConfig();
  return { ...base, random: { ...base.random, ...overrides } };
}

type Task = { id: number; callback: () => void; cancelled: boolean };

function manualScheduler(): { scheduler: Scheduler; run: () => void; sets: number } {
  const tasks: Task[] = [];
  let nextId = 1;
  let sets = 0;
  return {
    get sets() {
      return sets;
    },
    scheduler: {
      set(callback: () => void): number {
        sets += 1;
        const task = { id: nextId, callback, cancelled: false };
        nextId += 1;
        tasks.push(task);
        return task.id;
      },
      clear(timer: unknown): void {
        const task = tasks.find((item) => item.id === timer);
        if (task) {
          task.cancelled = true;
        }
      },
    },
    run(): void {
      const queued = tasks.splice(0);
      for (const task of queued) {
        if (!task.cancelled) {
          task.callback();
        }
      }
    },
  };
}

function memoryStorage(): StorageLike & {
  items: Map<string, string>;
  gates: Array<() => void>;
  started: string[];
} {
  const items = new Map<string, string>();
  const gates: Array<() => void> = [];
  const started: string[] = [];
  return {
    items,
    gates,
    started,
    async getItem(key: string): Promise<unknown> {
      return items.get(key);
    },
    async setItem(key: string, value: string): Promise<void> {
      started.push(value);
      await new Promise<void>((resolve) => {
        gates.push(() => {
          items.set(key, value);
          resolve();
        });
      });
    },
    async removeItem(key: string): Promise<void> {
      items.delete(key);
    },
  };
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("timed out waiting for storage");
}

test("does not persist invalid settings or a debounced write after cancellation", async () => {
  const clock = manualScheduler();
  const storage = memoryStorage();
  const store = createConfigStore(storage, { scheduler: clock.scheduler, debounceMs: 500 });
  store.schedule(config({ length: 3 }));
  assert.equal(clock.sets, 0);

  store.schedule(config({ length: 16 }));
  store.cancelPending();
  clock.run();
  await store.flush();
  assert.equal(storage.items.size, 0);
});

test("serializes overlapping writes", async () => {
  const clock = manualScheduler();
  const storage = memoryStorage();
  const store = createConfigStore(storage, { scheduler: clock.scheduler });
  const first = config({ length: 10 });
  const second = config({ length: 11 });

  store.schedule(first);
  const firstFlush = store.flush();
  await waitFor(() => storage.gates.length === 1);
  store.schedule(second);
  const secondFlush = store.flush();
  assert.equal(storage.gates.length, 1);

  const releaseFirst = storage.gates.shift();
  releaseFirst?.();
  await waitFor(() => storage.gates.length === 1);
  const releaseSecond = storage.gates.shift();
  releaseSecond?.();
  await firstFlush;
  await secondFlush;

  assert.equal(storage.started.length, 2);
  assert.equal(storage.items.get(CONFIG_STORAGE_KEY), serializeConfig(second));
});

test("reset cancels timers, drops queued writes, waits for the in-flight write, then stores defaults", async () => {
  const clock = manualScheduler();
  const storage = memoryStorage();
  const store = createConfigStore(storage, { scheduler: clock.scheduler });
  const inFlight = config({ length: 12, excludedCharacters: "Z" });
  const queued = config({ length: 13, excludedCharacters: "Y" });

  store.schedule(inFlight);
  const flushInFlight = store.flush();
  await waitFor(() => storage.gates.length === 1);
  store.schedule(queued);
  const flushQueued = store.flush();
  assert.equal(storage.started.length, 1);

  const resetPromise = store.reset();
  const releaseInFlight = storage.gates.shift();
  releaseInFlight?.();
  await waitFor(() => storage.gates.length === 1);
  assert.equal(storage.started.length, 2);
  assert.equal(storage.started[1], serializeConfig(createDefaultConfig()));
  assert.notEqual(storage.started[1], serializeConfig(queued));

  const releaseDefaults = storage.gates.shift();
  releaseDefaults?.();
  await flushInFlight;
  await flushQueued;
  await resetPromise;
  clock.run();
  await store.flush();

  assert.equal(storage.items.get(CONFIG_STORAGE_KEY), serializeConfig(createDefaultConfig()));
  assert.equal(
    storage.started.some((value) => value === serializeConfig(queued)),
    false,
  );
});

test("load reports corrupt storage when the adapter throws and does not keep the thrown text", async () => {
  const store = createConfigStore({
    async getItem(): Promise<unknown> {
      throw new Error("disk said secret-password");
    },
    async setItem(): Promise<void> {
      return undefined;
    },
    async removeItem(): Promise<void> {
      return undefined;
    },
  });
  const loaded = await store.load();
  assert.equal(loaded.status, "corrupt");
  assert.equal(JSON.stringify(loaded).includes("secret-password"), false);
});

test("persists v2 before deleting v1 and does not read legacy data when the stable document is corrupt", async () => {
  const { policy, ...legacyRandom } = createDefaultConfig().random;
  void policy;
  const legacy = JSON.stringify({ version: 1, config: legacyRandom });
  const items = new Map<string, string>([[LEGACY_CONFIG_STORAGE_KEY, legacy]]);
  const order: string[] = [];
  const store = createConfigStore({
    async getItem(key: string): Promise<unknown> {
      order.push(`get:${key}`);
      return items.get(key);
    },
    async setItem(key: string, value: string): Promise<void> {
      order.push(`set:${key}`);
      items.set(key, value);
    },
    async removeItem(key: string): Promise<void> {
      order.push(`remove:${key}`);
      if (!items.has(CONFIG_STORAGE_KEY)) {
        throw new Error("removed legacy settings before v2 was stored");
      }
      items.delete(key);
    },
  });
  const loaded = await store.load();
  assert.equal(loaded.status, "valid");
  if (loaded.status === "valid") {
    assert.equal(loaded.config.type, "random");
    assert.equal(loaded.config.random.length, 20);
    assert.equal(loaded.config.memorable.wordCount, 6);
    assert.equal(loaded.config.pin.length, 6);
  }
  assert.equal(items.has(LEGACY_CONFIG_STORAGE_KEY), false);
  assert.ok(order.indexOf(`set:${CONFIG_STORAGE_KEY}`) < order.indexOf(`remove:${LEGACY_CONFIG_STORAGE_KEY}`));

  items.set(CONFIG_STORAGE_KEY, "{");
  items.set(LEGACY_CONFIG_STORAGE_KEY, legacy);
  const reads: string[] = [];
  const corruptStore = createConfigStore({
    async getItem(key: string): Promise<unknown> {
      reads.push(key);
      return items.get(key);
    },
    async setItem(): Promise<void> {
      throw new Error("corrupt storage must not be replaced from legacy settings");
    },
    async removeItem(): Promise<void> {
      throw new Error("corrupt storage must not be replaced from legacy settings");
    },
  });
  assert.equal((await corruptStore.load()).status, "corrupt");
  assert.deepEqual(reads, [CONFIG_STORAGE_KEY]);
});
