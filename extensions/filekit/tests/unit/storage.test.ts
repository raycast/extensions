import { describe, expect, it } from "vitest";
import {
  createMemoryStore,
  createVersionedStore,
  decodeDocument,
  type VersionedSpec,
} from "../../src/lib/storage/versioned";

interface Doc {
  count: number;
}

const spec: VersionedSpec<Doc> = {
  key: "doc",
  version: 2,
  fallback: () => ({ count: 0 }),
  validate: (data) =>
    typeof data === "object" && data !== null && typeof (data as Doc).count === "number"
      ? { count: (data as Doc).count }
      : undefined,
  migrate: (from, data) => (from === 1 && typeof data === "number" ? { count: data } : undefined),
};

describe("versioned storage", () => {
  it("falls back on missing, corrupt, future or dangerous data", () => {
    expect(decodeDocument(undefined, spec)).toEqual({ count: 0 });
    expect(decodeDocument("{oops", spec)).toEqual({ count: 0 });
    expect(decodeDocument(JSON.stringify({ version: 3, data: { count: 9 } }), spec)).toEqual({ count: 0 });
    expect(decodeDocument('{"version":2,"data":{"count":1,"__proto__":{"x":1}}}', spec)).toEqual({ count: 0 });
    expect(decodeDocument(JSON.stringify({ version: 2, data: { count: "1" } }), spec)).toEqual({ count: 0 });
  });

  it("migrates older versions", () => {
    expect(decodeDocument(JSON.stringify({ version: 1, data: 5 }), spec)).toEqual({ count: 5 });
    expect(decodeDocument(JSON.stringify({ version: 1, data: "x" }), spec)).toEqual({ count: 0 });
  });

  it("serialises concurrent updates", async () => {
    const store = createVersionedStore(createMemoryStore(), spec);
    await Promise.all(Array.from({ length: 25 }, () => store.update((d) => ({ count: d.count + 1 }))));
    expect(await store.read()).toEqual({ count: 25 });
  });
});

describe("damaged data", () => {
  it("keeps the original text aside, reports once, and starts fresh", async () => {
    const { createMemoryStore, createVersionedStore, damagedKey, onDamagedData } =
      await import("../../src/lib/storage/versioned");
    const spec = {
      key: "things",
      version: 2,
      fallback: () => [] as string[],
      validate: (d: unknown) =>
        Array.isArray(d) && d.every((x) => typeof x === "string") ? (d as string[]) : undefined,
    };
    const reports: string[] = [];
    onDamagedData((key, reason) => reports.push(`${key}:${reason}`));
    for (const [raw, reason] of [
      ["{not json", "unreadable"],
      ['{"version":3,"data":["future"]}', "newer-version"],
      ['{"version":1,"data":["old"]}', "not-migratable"],
      ['{"version":2,"data":[1]}', "invalid"],
      ['{"version":2,"data":{"__proto__":{}},"x":{"constructor":1}}', "unsafe"],
    ] as const) {
      const storage = createMemoryStore({ things: raw });
      const store = createVersionedStore(storage, spec);
      expect(await store.read()).toEqual([]);
      expect(await store.read()).toEqual([]);
      expect(storage.dump()[damagedKey("things")]).toBe(raw);
      expect(reports.pop()).toBe(`things:${reason}`);
      expect(reports).toEqual([]);
      await store.write(["new"]);
      expect(await store.read()).toEqual(["new"]);
      expect(storage.dump()[damagedKey("things")]).toBe(raw);
    }
    const clean = createMemoryStore();
    expect(await createVersionedStore(clean, spec).read()).toEqual([]);
    expect(clean.dump()).toEqual({});
    onDamagedData(undefined);
  });
});
