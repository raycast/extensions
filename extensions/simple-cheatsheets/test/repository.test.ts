import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createCheatsheetRepository,
  RECORD_KEY_PREFIX,
  RecordNotFoundError,
  RevisionConflictError,
  type StoredValueStore,
} from "../src/storage/cheatsheetRepository";

function createMemoryStore(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const store: StoredValueStore = {
    async allItems() {
      return Object.fromEntries(items);
    },
    async getItem(key) {
      return items.get(key);
    },
    async setItem(key, value) {
      if (typeof value !== "string") {
        throw new Error("Unexpected non-string value in test store.");
      }
      items.set(key, value);
    },
    async removeItem(key) {
      items.delete(key);
    },
  };
  return { store, items };
}

test("repository creates records and loads them with isolated unreadable entries", async () => {
  const { store, items } = createMemoryStore({
    "unrelated:key": "ignored",
    [`${RECORD_KEY_PREFIX}broken`]: "{not json",
    [`${RECORD_KEY_PREFIX}future`]: JSON.stringify({ schemaVersion: 99 }),
  });
  const repository = createCheatsheetRepository(store);

  const created = await repository.create({
    title: "Git 速查",
    description: "常用 Git 命令",
    category: "git",
    markdown: "  # Git\n\nstatus  \n",
  });

  assert.equal(created.revision, 1);
  assert.equal(created.schemaVersion, 2);
  assert.equal(created.title, "Git 速查");
  assert.equal(created.description, "常用 Git 命令");
  assert.equal(created.category, "git");
  assert.equal(created.markdown, "  # Git\n\nstatus  \n");

  const snapshot = await repository.loadLibrary();
  assert.deepEqual(snapshot.records, [created]);
  assert.equal(snapshot.unreadable.length, 2);
  assert.deepEqual(snapshot.unreadable.map((item) => item.key).sort(), [
    `${RECORD_KEY_PREFIX}broken`,
    `${RECORD_KEY_PREFIX}future`,
  ]);

  // Unreadable values remain untouched and unrelated keys are ignored.
  assert.equal(items.get(`${RECORD_KEY_PREFIX}broken`), "{not json");
  assert.equal(items.get("unrelated:key"), "ignored");
});

test("repository allows duplicate titles and keeps identities independent", async () => {
  const { store } = createMemoryStore();
  const repository = createCheatsheetRepository(store);

  const first = await repository.create({ title: "Same", description: "", category: "", markdown: "one" });
  const second = await repository.create({ title: "Same", description: "", category: "", markdown: "two" });

  assert.notEqual(first.id, second.id);
  const snapshot = await repository.loadLibrary();
  assert.equal(snapshot.records.length, 2);

  await repository.update(second.id, { title: "Same", description: "", category: "", markdown: "two changed" }, second.revision);
  assert.deepEqual(await repository.get(first.id), first);
  assert.equal((await repository.get(second.id)).markdown, "two changed");
});

test("repository update preserves unchanged records and detects stale revisions", async () => {
  const { store } = createMemoryStore();
  const repository = createCheatsheetRepository(store);
  const created = await repository.create({ title: "Notes", description: "Notes", category: "docs", markdown: "body" });

  const unchanged = await repository.update(
    created.id,
    { title: "Notes", description: "Notes", category: "docs", markdown: "body" },
    created.revision,
  );
  assert.equal(unchanged.status, "unchanged");
  assert.deepEqual(unchanged.record, created);

  const updated = await repository.update(
    created.id,
    { title: "Notes", description: "Notes", category: "docs", markdown: "body changed" },
    created.revision,
  );
  assert.equal(updated.status, "updated");
  assert.equal(updated.record.revision, 2);
  assert.equal(updated.record.createdAt, created.createdAt);
  assert.notEqual(updated.record.markdown, created.markdown);

  await assert.rejects(
    () =>
      repository.update(
        created.id,
        { title: "Stale edit", description: "", category: "", markdown: "stale" },
        created.revision,
      ),
    (error: unknown) => {
      assert.ok(error instanceof RevisionConflictError);
      assert.equal(error.current.revision, 2);
      assert.equal(error.current.markdown, "body changed");
      return true;
    },
  );

  // Explicit overwrite wins using the latest stored record.
  const overwritten = await repository.overwrite(created.id, {
    title: "Forced",
    description: "",
    category: "",
    markdown: "forced body",
  });
  assert.equal(overwritten.status, "updated");
  assert.equal(overwritten.record.revision, 3);
  assert.equal(overwritten.record.markdown, "forced body");
});

test("repository delete removes a record and reports missing or unreadable ids", async () => {
  const { store, items } = createMemoryStore({
    [`${RECORD_KEY_PREFIX}damaged`]: "not json",
  });
  const repository = createCheatsheetRepository(store);
  const first = await repository.create({ title: "First", description: "", category: "", markdown: "a" });
  const second = await repository.create({ title: "Second", description: "", category: "", markdown: "b" });

  await repository.delete(first.id);
  await assert.rejects(() => repository.get(first.id), RecordNotFoundError);
  assert.deepEqual((await repository.loadLibrary()).records, [second]);
  assert.equal(items.has(`${RECORD_KEY_PREFIX}${first.id}`), false);

  await assert.rejects(() => repository.delete(first.id), RecordNotFoundError);
  // Damaged records are never silently deleted or overwritten.
  await assert.rejects(
    () => repository.delete("damaged"),
    /Could not load this cheatsheet/u,
  );
  assert.equal(items.get(`${RECORD_KEY_PREFIX}damaged`), "not json");
});

test("repository rejects invalid drafts and propagates storage failures", async () => {
  const { store, items } = createMemoryStore();
  const repository = createCheatsheetRepository(store);

  await assert.rejects(
    () => repository.create({ title: " ", description: "", category: "", markdown: "body" }),
    /Could not save the cheatsheet/u,
  );
  assert.equal(items.size, 0);

  const failingStore: StoredValueStore = {
    ...store,
    async setItem() {
      throw new Error("Storage is full.");
    },
  };
  const failingRepository = createCheatsheetRepository(failingStore);
  await assert.rejects(
    () => failingRepository.create({ title: "Valid", description: "", category: "", markdown: "body" }),
    /Storage is full\./u,
  );
  assert.equal((await failingRepository.loadLibrary()).records.length, 0);
});