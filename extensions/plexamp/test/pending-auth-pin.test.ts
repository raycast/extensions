import assert from "node:assert/strict";
import test from "node:test";
import {
  PENDING_AUTH_PIN_KEY,
  isPendingAuthPinExpired,
  readPendingAuthPin,
  removePendingAuthPin,
  writePendingAuthPin,
  type PinStorage,
} from "../src/pending-auth-pin.ts";

function createMemoryStorage(): PinStorage & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async getItem(key: string) {
      return store.get(key);
    },
    async setItem(key: string, value: string | number | boolean) {
      store.set(key, String(value));
    },
    async removeItem(key: string) {
      store.delete(key);
    },
  };
}

test("writePendingAuthPin and readPendingAuthPin round-trip a valid pending PIN", async () => {
  const storage = createMemoryStorage();
  const pin = {
    id: "12345",
    code: "abc-code",
    authUrl: "https://app.plex.tv/auth#?code=abc-code",
    expiresIn: 1800,
    expiresAt: 20_000,
  };

  await writePendingAuthPin(storage, pin);
  const loaded = await readPendingAuthPin(storage, 10_000);
  assert.deepEqual(loaded, pin);
});

test("readPendingAuthPin removes and discards expired PINs", async () => {
  const storage = createMemoryStorage();
  await writePendingAuthPin(storage, {
    id: "12345",
    code: "abc-code",
    authUrl: "https://app.plex.tv/auth#?code=abc-code",
    expiresIn: 60,
    expiresAt: 10_000,
  });

  assert.equal(isPendingAuthPinExpired({ id: "1", code: "c", authUrl: "u", expiresAt: 10_000 }, 10_000), true);
  assert.equal(await readPendingAuthPin(storage, 10_000), undefined);
  assert.equal(storage.store.has(PENDING_AUTH_PIN_KEY), false);
});

test("readPendingAuthPin cleans up malformed JSON or incomplete PIN objects", async () => {
  const storage = createMemoryStorage();
  await storage.setItem(PENDING_AUTH_PIN_KEY, "{not valid json");
  assert.equal(await readPendingAuthPin(storage), undefined);
  assert.equal(storage.store.has(PENDING_AUTH_PIN_KEY), false);

  await storage.setItem(PENDING_AUTH_PIN_KEY, JSON.stringify({ id: "123" }));
  assert.equal(await readPendingAuthPin(storage), undefined);
  assert.equal(storage.store.has(PENDING_AUTH_PIN_KEY), false);
});

test("removePendingAuthPin clears stored PIN", async () => {
  const storage = createMemoryStorage();
  await writePendingAuthPin(storage, {
    id: "12345",
    code: "abc-code",
    authUrl: "https://app.plex.tv/auth#?code=abc-code",
  });
  await removePendingAuthPin(storage);
  assert.equal(storage.store.has(PENDING_AUTH_PIN_KEY), false);
});
