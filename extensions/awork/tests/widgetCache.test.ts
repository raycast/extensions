import type { Cache } from "@raycast/api";
import { cachedAccount, readSnapshot, saveAccount, snapshotKey } from "../src/composables/WidgetCache";

const store = new Map<string, string>();
const cache = {
  get: (k: string) => store.get(k),
  set: (k: string, v: string) => store.set(k, v),
  remove: (k: string) => store.delete(k),
} as unknown as Cache;
const account = { userId: "me", url: "https://workspace.awork.test" };
const now = new Date(2026, 1, 1, 16);
const item = { kind: "task", id: "123e4567-e89b-42d3-a456-426614174000", name: "Design" };
beforeEach(() => store.clear());
function seed(key: string, data: unknown) {
  cache.set(snapshotKey(account, key), JSON.stringify({ ...account, timestamp: now.getTime(), data }));
  return readSnapshot(cache, account, key, now);
}
it.each(["{", "null", "{}", '{"data":1}', JSON.stringify({ ...account, timestamp: 0, data: 5 })])(
  "discards a partial or expired snapshot %s",
  (value) => {
    const id = snapshotKey(account, "today");
    cache.set(id, value);
    expect(readSnapshot(cache, account, "today", now)).toBeUndefined();
    expect(store.size).toBe(0);
  },
);
it.each<[string, unknown]>([
  ["today", -1],
  ["today", "15"],
  ["counts:all", []],
  ["counts:new", [{ source: "private", count: 1 }]],
  ["counts:new", [{ source: "new", count: -1 }]],
  ["counts:new", null],
  ["recent:{}", [null]],
  ["recent:{}", [{ ...item, id: "broken" }]],
  ["recent:{}", [{ ...item, projectId: 42 }]],
  ["recent:{}", [{ ...item, isBillable: "false" }]],
])("rejects malformed widget data for %s", (key, data) => {
  expect(seed(key, data)).toBeUndefined();
  expect(store.size).toBe(0);
});
it.each<[string, unknown]>([
  ["today", 0],
  ["counts:private", [{ source: "private", count: 0 }]],
  ["recent:{}", []],
  ["recent:{}", [item]],
])("restores valid %s data", (key, data) => {
  expect(seed(key, data)?.data).toEqual(data);
});
it("binds the identity to one token and rejects invalid workspace origins", () => {
  saveAccount(cache, "first", account);
  expect(cachedAccount(cache, "second")).toBeUndefined();
  expect(cachedAccount(cache, "first")).toEqual(account);
  saveAccount(cache, "second", { ...account, url: "file:///tmp" });
  expect(cachedAccount(cache, "second")).toBeUndefined();
  expect(store.size).toBe(0);
});
