import { Cache } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearLastQuery, getLastQuery, LAST_QUERY_TTL_MS, setLastQuery } from "./lastQuery";

const LAST_QUERY_KEY = "last-query-state";

const testState = vi.hoisted(() => ({
  caches: new Map<string, Map<string, string>>(),
  logWarn: vi.fn(),
}));

vi.mock("@raycast/api", async () => {
  const { createCacheMock } = await import("@/test-support/raycastStorage");
  return { Cache: createCacheMock(testState.caches) };
});

vi.mock("@/shared/logger", () => ({
  logWarn: testState.logWarn,
}));

function rawCache() {
  return testState.caches.get("search-word");
}

beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  testState.logWarn.mockReset();
  clearLastQuery();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("lastQuery", () => {
  it("round-trips text with and without manualTargetLanguage", () => {
    setLastQuery("house");
    expect(getLastQuery()).toEqual({ text: "house" });

    setLastQuery("house", "ja");
    expect(getLastQuery()).toEqual({ text: "house", manualTargetLanguage: "ja" });
  });

  it("returns the entry before TTL and expires and removes it at or after LAST_QUERY_TTL_MS", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    setLastQuery("house", "fr");

    vi.advanceTimersByTime(LAST_QUERY_TTL_MS - 1);
    expect(getLastQuery()).toEqual({ text: "house", manualTargetLanguage: "fr" });

    vi.advanceTimersByTime(1);
    expect(getLastQuery()).toBeUndefined();
    expect(rawCache()?.has(LAST_QUERY_KEY)).toBe(false);
  });

  it("drops an invalid manualTargetLanguage while keeping valid text", () => {
    rawCache()?.set(
      LAST_QUERY_KEY,
      JSON.stringify({
        text: "house",
        manualTargetLanguage: "not-a-lang",
        expiresAt: Date.now() + LAST_QUERY_TTL_MS,
      }),
    );

    expect(getLastQuery()).toEqual({ text: "house" });
  });

  it.each([
    { name: "malformed JSON", payload: 'not-json{"text":"house"}' },
    { name: "missing expiresAt", payload: JSON.stringify({ text: "house" }) },
    { name: "non-finite expiresAt", payload: JSON.stringify({ text: "house", expiresAt: null }) },
    { name: "empty text", payload: JSON.stringify({ text: "", expiresAt: Date.now() + LAST_QUERY_TTL_MS }) },
  ])("cleans up and returns undefined for $name", ({ payload }) => {
    rawCache()?.set(LAST_QUERY_KEY, payload);

    expect(getLastQuery()).toBeUndefined();
    expect(rawCache()?.has(LAST_QUERY_KEY)).toBe(false);
    expect(JSON.stringify(testState.logWarn.mock.calls)).not.toContain("house");
  });

  it("clears prior entry and skips writing when serialized entry exceeds 64 KB", () => {
    setLastQuery("previous");
    expect(getLastQuery()).toEqual({ text: "previous" });

    const oversized = "a".repeat(64 * 1024);
    setLastQuery(oversized);

    expect(getLastQuery()).toBeUndefined();
    expect(rawCache()?.has(LAST_QUERY_KEY)).toBe(false);
  });

  it("removes the stored entry when clearLastQuery is called", () => {
    setLastQuery("house", "ja");
    expect(getLastQuery()).toEqual({ text: "house", manualTargetLanguage: "ja" });

    clearLastQuery();

    expect(getLastQuery()).toBeUndefined();
    expect(rawCache()?.has(LAST_QUERY_KEY)).toBe(false);
  });

  it("does not throw and never logs query text when Cache methods throw", () => {
    const secretQuery = "confidential lookup phrase";

    vi.spyOn(Cache.prototype, "set").mockImplementation(() => {
      throw new Error("cache set failed");
    });
    expect(() => setLastQuery(secretQuery, "ja")).not.toThrow();

    vi.spyOn(Cache.prototype, "get").mockImplementation(() => {
      throw new Error("cache get failed");
    });
    expect(getLastQuery()).toBeUndefined();

    vi.spyOn(Cache.prototype, "remove").mockImplementation(() => {
      throw new Error("cache remove failed");
    });
    expect(() => clearLastQuery()).not.toThrow();

    expect(testState.logWarn).toHaveBeenCalled();
    expect(JSON.stringify(testState.logWarn.mock.calls)).not.toContain(secretQuery);
  });
});
