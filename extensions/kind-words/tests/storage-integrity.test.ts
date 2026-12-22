import { beforeEach, describe, expect, it, vi } from "vitest";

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
    removeItem: async (key: string) => void store.delete(key),
    allItems: async () => Object.fromEntries(store),
  },
}));
vi.mock("@raycast/utils", () => ({ showFailureToast: vi.fn() }));

const { KEYS, readJSON, updateJSON, readSaved, updateSaved, customList, getRecent } =
  await import("../src/lib/storage");
const note = { id: "one", kind: "note" as const, text: "Thanks.", savedAt: "2026-12-21T00:00:00.000Z" };

beforeEach(() => store.clear());

describe("storage integrity", () => {
  it("never deletes custom writing while reading invalid JSON", async () => {
    store.set(KEYS.custom, '[{"text":"unfinished');
    await expect(readJSON(KEYS.custom, [], customList)).rejects.toThrow();
    expect(store.get(KEYS.custom)).toBe('[{"text":"unfinished');
  });

  it.each([
    ["wrong root", { notes: [note] }],
    ["invalid entry", [note, { text: "another note" }]],
    ["duplicate id", [note, { ...note, text: "other" }]],
    ["invalid date", [{ ...note, savedAt: "bad" }]],
    ["empty text", [{ ...note, text: "  " }]],
    ["empty id", [{ ...note, id: "" }]],
  ])("preserves the original saved data on %s", async (_, raw) => {
    const original = JSON.stringify(raw);
    store.set(KEYS.saved, original);
    await expect(updateSaved(() => [])).rejects.toThrow();
    expect(store.get(KEYS.saved)).toBe(original);
  });

  it("rejects duplicate custom ids before editing either entry", async () => {
    const entry = { id: "custom-1", text: "Hi", tone: "warm", setting: "work", createdAt: note.savedAt };
    const original = JSON.stringify([entry, { ...entry, text: "Hello" }]);
    store.set(KEYS.custom, original);
    await expect(updateJSON(KEYS.custom, [], () => [], customList)).rejects.toThrow();
    expect(store.get(KEYS.custom)).toBe(original);
  });

  it("ignores broken history without modifying it on read", async () => {
    store.set(KEYS.recent("prompts"), "broken");
    expect(await getRecent("prompts")).toEqual([]);
    expect(store.get(KEYS.recent("prompts"))).toBe("broken");
  });
});

describe("independent command bundles", () => {
  it("keeps both notes when different commands save at once", async () => {
    vi.resetModules();
    const second = await import("../src/lib/storage");
    expect(second.updateSaved).not.toBe(updateSaved);
    const other = { ...note, id: "two", text: "You helped." };
    await Promise.all([updateSaved((items) => [note, ...items]), second.updateSaved((items) => [other, ...items])]);
    const persisted = await readSaved();
    expect(persisted.map((i) => i.id).sort()).toEqual(["one", "two"]);
  });
});

describe("upgrades from the saved array", () => {
  const other = { ...note, id: "two", text: "It helped." };
  const legacy = JSON.stringify([note, other]);

  it("reads old saves without rewriting them, including on a no-op", async () => {
    store.set(KEYS.saved, legacy);
    expect(await readSaved()).toEqual([note, other]);
    await updateSaved((list) => list);
    expect([...store]).toEqual([[KEYS.saved, legacy]]);
  });

  it("can retry an interrupted upgrade without duplicating or dropping an item", async () => {
    store.set(KEYS.saved, legacy);
    const { LocalStorage } = await import("@raycast/api");
    const set = LocalStorage.setItem;
    const spy = vi.spyOn(LocalStorage, "setItem").mockImplementationOnce(set).mockRejectedValueOnce(new Error("full"));
    await expect(updateSaved(() => [note])).rejects.toThrow("full");
    spy.mockRestore();
    expect(store.get(KEYS.saved)).toBe(legacy);
    expect(await readSaved()).toEqual([note, other]);
    await updateSaved((list) => list.filter((item) => item.id !== other.id));
    expect(await readSaved()).toEqual([note]);
    expect(store.has(KEYS.saved)).toBe(false);
    expect([...store.values()].join("")).not.toContain(other.text);
  });

  it("doesn't let a late migration restore a removal by another command", async () => {
    store.set(KEYS.saved, legacy);
    vi.resetModules();
    const second = await import("../src/lib/storage");
    const { LocalStorage } = await import("@raycast/api");
    const set = LocalStorage.setItem;
    const spy = vi.spyOn(LocalStorage, "setItem").mockImplementationOnce(async (key, value) => {
      await second.updateSaved((list) => list.filter((item) => item.id !== note.id));
      await set(key, value);
    });
    await updateSaved((list) => list.filter((item) => item.id !== other.id));
    spy.mockRestore();
    expect(await readSaved()).toEqual([]);
  });

  it("keeps a malformed individual record intact", async () => {
    store.set("saved:wrong", JSON.stringify(note));
    store.set("saved:bad", "invalid JSON");
    await updateSaved(() => [note]);
    expect(await readSaved()).toEqual([note]);
    await expect(updateSaved(() => [{ ...note, id: "wrong" }])).rejects.toThrow();
    expect(store.get("saved:bad")).toBe("invalid JSON");
    expect(store.get("saved:wrong")).toBe(JSON.stringify(note));
  });
});

it("skips writing an unchanged value", async () => {
  await updateJSON<string[]>("k", [], (items) => items);
  expect(store.has("k")).toBe(false);
});

it("stores only one copy when two commands save the same note", async () => {
  vi.resetModules();
  const second = await import("../src/lib/storage");
  const { addSaved } = await import("../src/lib/saved");
  const draft = { kind: "note" as const, text: "Thanks!" };
  await Promise.all([
    updateSaved((list) => addSaved(list, draft)),
    second.updateSaved((list) => addSaved(list, draft)),
  ]);
  expect(await readSaved()).toHaveLength(1);
});

it("offers usable custom lines without writing a filtered list over the originals", async () => {
  const entry = { id: "custom-1", text: "Hi", tone: "warm", setting: "work" };
  const raw = JSON.stringify([entry, { ...entry, id: "custom-2", text: "  " }]);
  store.set(KEYS.custom, raw);
  expect(await readJSON(KEYS.custom, [], customList)).toEqual([entry]);
  await expect(updateJSON(KEYS.custom, [], () => [], customList)).rejects.toThrow();
  expect(store.get(KEYS.custom)).toBe(raw);
});
