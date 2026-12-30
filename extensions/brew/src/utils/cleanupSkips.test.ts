import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => new Map<string, string>());

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => store.get(key),
    setItem: async (key: string, value: string) => void store.set(key, value),
  },
}));

import { loadCleanupSkips, setCleanupSkip } from "./cleanupSkips";

describe("cleanup skip list", () => {
  beforeEach(() => store.clear());

  it("is empty when nothing was saved", async () => {
    await expect(loadCleanupSkips()).resolves.toEqual([]);
  });

  it("round-trips the names the user skipped", async () => {
    await setCleanupSkip("node", true);
    await setCleanupSkip("caddy", true);
    await setCleanupSkip("node", false);
    await expect(loadCleanupSkips()).resolves.toEqual(["caddy"]);
  });

  // Reading a bad value as empty would delete the versions the user asked to keep.
  it.each([
    ["not an array", JSON.stringify({ node: true })],
    ["a non-string entry", JSON.stringify(["node", 3])],
  ])("throws on %s instead of reading it as empty", async (_label, raw) => {
    store.set("cleanup.skipped", raw);
    await expect(loadCleanupSkips()).rejects.toThrow("could not be read");
  });

  it("throws on a value that is not JSON", async () => {
    store.set("cleanup.skipped", "node,caddy");
    await expect(loadCleanupSkips()).rejects.toThrow();
  });

  it("refuses to save over an unreadable value", async () => {
    store.set("cleanup.skipped", JSON.stringify(["node", 3]));
    await expect(setCleanupSkip("caddy", true)).rejects.toThrow();
    expect(store.get("cleanup.skipped")).toBe(JSON.stringify(["node", 3]));
  });
});
