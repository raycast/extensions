import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addFavorite,
  matchesContactQuery,
  readContacts,
  recordRecent,
  removeRecent,
  setFavoritePinned,
  updateFavorite,
} from "../src/contacts";

const items = vi.hoisted(() => new Map<string, string | number | boolean>());

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    allItems: async () => Object.fromEntries(items),
    getItem: async (key: string) => items.get(key),
    setItem: async (key: string, value: number | string) => {
      items.set(key, value);
    },
    removeItem: async (key: string) => {
      items.delete(key);
    },
  },
}));

beforeEach(() => {
  items.clear();
});

it("finds edited favorites by display name and tag and keeps pins when clearing labels", async () => {
  await addFavorite("studio.notes");
  await setFavoritePinned("studio.notes", true);
  await updateFavorite("studio.notes", { alias: "Studio", tag: " work " });
  const [favorite] = (await readContacts()).favorites;
  expect(favorite).toEqual({
    username: "studio.notes",
    alias: "Studio",
    tag: "work",
    pinned: true,
  });
  expect(matchesContactQuery(favorite, "WORK")).toBe(true);
  await updateFavorite("studio.notes", { alias: "", tag: "" });
  expect((await readContacts()).favorites).toEqual([
    { username: "studio.notes", pinned: true },
  ]);
});

describe("recent storage", () => {
  it("evicts the actual legacy key so an older chat cannot resurface", async () => {
    items.set("favorite:oldest", true);
    items.set("recent:oldest", 1);
    for (let i = 1; i <= 9; i++) items.set(`recent:user:u${i}`, i + 1);

    await recordRecent("group", "12345");
    expect(items.has("recent:oldest")).toBe(false);
    expect((await readContacts()).recents).toHaveLength(10);

    await removeRecent("group", "12345");
    const { favorites, recents } = await readContacts();
    expect(recents).toHaveLength(9);
    expect(favorites).toEqual([{ username: "oldest", pinned: true }]);
  });

  it("keeps the newer copy of each chat before applying the limit", async () => {
    items.set("recent:alpha", 1);
    items.set("recent:user:alpha", 50);
    items.set("recent:user:beta", 2);
    items.set("recent:beta", 40);
    for (let i = 1; i <= 7; i++) items.set(`recent:user:u${i}`, i + 2);

    await recordRecent("group", "12345");
    expect(items.size).toBe(10);
    expect(items.get("recent:user:alpha")).toBe(50);
    expect(items.get("recent:beta")).toBe(40);
    expect(items.get("recent:user:u1")).toBe(3);

    await recordRecent("user", "beta");
    expect(items.has("recent:beta")).toBe(false);
    expect(items.get("recent:user:beta")).toBeGreaterThan(40);
    expect((await readContacts()).recents).toHaveLength(10);
  });
});
