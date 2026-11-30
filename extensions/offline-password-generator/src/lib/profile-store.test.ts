import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig } from "./defaults";
import { createConfigStore } from "./persistence";
import { createProfileStore, profileMutationsAllowed, PROFILE_STORAGE_KEY } from "./profile-store";
import { createUserProfile, profileFromActiveMode } from "./profiles";
import { CONFIG_STORAGE_KEY } from "./types";
import { serializeConfig } from "./validate";

const FIRST = "00000000-0000-4000-8000-000000000001";
const secret = "profile-secret-value";

function memory() {
  const items = new Map<string, string>();
  return {
    items,
    async getItem(key: string) {
      return items.get(key);
    },
    async setItem(key: string, value: string) {
      items.set(key, value);
    },
    async removeItem(key: string) {
      items.delete(key);
    },
  };
}

test("does not overwrite corrupt profiles and keeps unsupported documents read-only", async () => {
  const storage = memory();
  storage.items.set(PROFILE_STORAGE_KEY, "{");
  const store = createProfileStore(storage);
  const loaded = await store.load();
  assert.equal(loaded.status, "corrupt");
  assert.equal(storage.items.get(PROFILE_STORAGE_KEY), "{");
  assert.equal(profileMutationsAllowed(loaded), false);
  const blocked = await store.save(loaded.revision, []);
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.reason, "corrupt");
  }
  const unconfirmed = await store.resetCorrupt(loaded.revision, false);
  assert.equal(unconfirmed.ok, false);
  assert.equal(storage.items.get(PROFILE_STORAGE_KEY), "{");
  const reset = await store.resetCorrupt(loaded.revision, true);
  assert.equal(reset.ok, true);

  storage.items.set(PROFILE_STORAGE_KEY, JSON.stringify({ version: 9, profiles: [] }));
  const future = await store.load();
  assert.equal(future.status, "unsupported-version");
  assert.equal(profileMutationsAllowed(future), false);
  const write = await store.save(future.revision, []);
  const wiped = await store.resetCorrupt(future.revision, true);
  assert.equal(write.ok, false);
  assert.equal(wiped.ok, false);
  if (!write.ok && !wiped.ok) {
    assert.equal(write.reason, "read-only");
    assert.equal(wiped.reason, "read-only");
  }
  assert.equal(storage.items.get(PROFILE_STORAGE_KEY), JSON.stringify({ version: 9, profiles: [] }));
});

test("a stale save loses to a newer profile document", async () => {
  const storage = memory();
  const first = createProfileStore(storage);
  const second = createProfileStore(storage);
  const loaded = await first.load();
  const other = await second.load();
  const profile = profileFromActiveMode(createDefaultConfig(), "Work", FIRST);
  const saved = await first.save(loaded.revision, createUserProfile([], profile).ok ? [profile] : []);
  assert.equal(saved.ok, true);
  const stale = await second.save(other.revision, []);
  assert.equal(stale.ok, false);
  if (!stale.ok) {
    assert.equal(stale.reason, "conflict");
  }
  const current = await first.load();
  assert.equal(current.status, "valid");
  if (current.status === "valid") {
    assert.equal(current.profiles[0]?.name, "Work");
  }
});

test("the revision returned by save matches the next load", async () => {
  const storage = memory();
  const store = createProfileStore(storage);
  const loaded = await store.load();
  const profile = profileFromActiveMode(createDefaultConfig(), "Work", FIRST);
  const created = createUserProfile([], profile);
  assert.equal(created.ok, true);
  if (!created.ok) {
    return;
  }
  const saved = await store.save(loaded.revision, created.profiles);
  assert.equal(saved.ok, true);
  if (!saved.ok) {
    return;
  }
  const current = await store.load();
  assert.equal(current.status, "valid");
  if (current.status !== "valid") {
    return;
  }
  assert.deepEqual(saved.revision, current.revision);
  const renamed = profileFromActiveMode(createDefaultConfig(), "Home", FIRST);
  const updated = createUserProfile([], renamed);
  assert.equal(updated.ok, true);
  if (!updated.ok) {
    return;
  }
  const second = await store.save(saved.revision, updated.profiles);
  assert.equal(second.ok, true);
});

test("config reset does not remove profiles or echo a nested secret", async () => {
  const storage = memory();
  storage.items.set(CONFIG_STORAGE_KEY, serializeConfig(createDefaultConfig()));
  storage.items.set(PROFILE_STORAGE_KEY, JSON.stringify({ version: 1, profiles: [{ password: secret }] }));
  const profiles = createProfileStore(storage);
  const loaded = await profiles.load();
  assert.equal(loaded.status, "corrupt");
  assert.equal(JSON.stringify(loaded).includes(secret), false);
  await createConfigStore(storage).reset();
  assert.equal(storage.items.get(PROFILE_STORAGE_KEY)?.includes(secret), true);
  assert.notEqual(storage.items.get(CONFIG_STORAGE_KEY), undefined);
});
