import { beforeEach, describe, expect, it, vi } from "vitest";

/** In-memory LocalStorage whose reads and writes yield, so interleaved updates would actually interleave. */
const store = new Map<string, string>();
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => {
      await tick();
      return store.get(key);
    },
    setItem: async (key: string, value: string) => {
      await tick();
      store.set(key, value);
    },
    removeItem: async (key: string) => {
      store.delete(key);
    },
  },
}));

const { updateJSON, readJSON } = await import("../src/lib/storage");

beforeEach(() => store.clear());

describe("updateJSON", () => {
  it("keeps both of two concurrent prepends", async () => {
    await Promise.all([
      updateJSON<string[]>("k", [], (list) => ["a", ...list]),
      updateJSON<string[]>("k", [], (list) => ["b", ...list]),
    ]);
    expect((await readJSON<string[]>("k", [])).sort()).toEqual(["a", "b"]);
  });

  it("keeps going after a failed update", async () => {
    await expect(
      updateJSON<string[]>("k", [], () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await updateJSON<string[]>("k", [], (list) => ["c", ...list]);
    expect(await readJSON<string[]>("k", [])).toEqual(["c"]);
  });
});

it("still picks a line when all candidates share the current id", async () => {
  const { pickFresh } = await import("../src/lib/pick");
  const row = { id: "a" };
  expect(pickFresh([row, row], ["a"], "a")).toBe(row);
});
