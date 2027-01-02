import assert from "node:assert/strict";
import test from "node:test";
import { KeyValueStorage, MAX_RECENT_SEARCHES, RecentSearchStore } from "../src/lib/recent-search-store";

class InMemoryKeyValueStorage implements KeyValueStorage {
  readonly data = new Map<string, string>();
  getDelayMs = 0;

  async getItem(key: string): Promise<string | undefined> {
    if (this.getDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.getDelayMs));
    }
    return this.data.get(key);
  }

  async setItem(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.data.delete(key);
  }
}

test("RecentSearchStore recovers safely from corrupt JSON, deduplicates, and caps entries", async () => {
  const storage = new InMemoryKeyValueStorage();
  storage.data.set("test-key", "not-valid-json");

  const store = new RecentSearchStore(storage, { key: "test-key" });
  const initial = await store.load();
  assert.deepEqual(initial, []);

  await store.commit("  first ");
  await store.commit("second");
  await store.commit("first");
  await store.commit("   ");
  assert.deepEqual(store.getSnapshot(), ["first", "second"]);

  for (let i = 0; i < 10; i += 1) {
    await store.commit(`item-${i}`);
  }
  assert.equal(store.getSnapshot().length, MAX_RECENT_SEARCHES);
  assert.equal(store.getSnapshot()[0], "item-9");

  await store.remove("item-8");
  assert.equal(store.getSnapshot().includes("item-8"), false);

  await store.clear();
  assert.deepEqual(store.getSnapshot(), []);
  assert.equal(storage.data.has("test-key"), false);
});

test("RecentSearchStore serializes concurrent load and commit without losing persisted items", async () => {
  const storage = new InMemoryKeyValueStorage();
  storage.data.set("test-key", JSON.stringify(["existing-1", "existing-2"]));
  storage.getDelayMs = 25;

  const store = new RecentSearchStore(storage, { key: "test-key" });
  const notifications: (readonly string[])[] = [];
  store.subscribe((items) => notifications.push(items));

  const loadPromise = store.load();
  const commitPromise = store.commit("new-query");

  await Promise.all([loadPromise, commitPromise]);

  assert.deepEqual(store.getSnapshot(), ["new-query", "existing-1", "existing-2"]);
  assert.deepEqual(JSON.parse(storage.data.get("test-key") ?? "[]"), ["new-query", "existing-1", "existing-2"]);
  assert.equal(notifications.length, 2);
});
