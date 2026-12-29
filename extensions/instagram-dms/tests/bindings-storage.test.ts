import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  readBindings,
  resolveLaunchQuery,
  upsertBinding,
} from "../src/bindings";
import { dmUrl, threadUrl } from "../src/instagram";

const { items, setItem } = vi.hoisted(() => {
  const items = new Map<string, string>();
  const setItem = vi.fn(async (key: string, value: string) => {
    items.set(key, value);
  });
  return { items, setItem };
});

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    allItems: async () => Object.fromEntries(items),
    getItem: async (key: string) => items.get(key),
    removeItem: async (key: string) => items.delete(key),
    setItem,
  },
}));

beforeEach(() => {
  items.clear();
  setItem.mockClear();
});

const group = {
  nickname: "Design Team",
  kind: "group",
  target: "12345678901",
  pinned: true,
  tag: "Work",
} as const;
const user = { nickname: "Mel", kind: "user", target: "@ig.melody" } as const;

describe("nickname storage", () => {
  it("prevents duplicate adds and renames after normalization", async () => {
    await upsertBinding(group);
    await upsertBinding(user);
    const before = await readBindings();
    const duplicate = { ...user, nickname: "  DESIGN   team " };
    await expect(upsertBinding(duplicate)).rejects.toThrow(/already in use/);
    await expect(
      upsertBinding({ ...duplicate, previousNickname: user.nickname }),
    ).rejects.toThrow(/already in use/);
    expect(await readBindings()).toEqual(before);
  });

  it("preserves the original nickname if saving a rename fails", async () => {
    const original = await upsertBinding(group);
    setItem.mockRejectedValueOnce(new Error("Write failed"));
    await expect(
      upsertBinding({
        ...group,
        previousNickname: group.nickname,
        nickname: "New",
      }),
    ).rejects.toThrow("Write failed");
    expect(await readBindings()).toEqual([original]);
  });

  it("allows edits and carries pins and tags through a successful rename", async () => {
    await upsertBinding(group);
    const edit = {
      previousNickname: group.nickname,
      kind: "group",
      target: "987654321",
    } as const;
    await upsertBinding({ ...edit, nickname: "design team" });
    expect((await resolveLaunchQuery("Design Team"))?.url).toBe(
      threadUrl(edit.target),
    );
    await upsertBinding({ ...edit, nickname: "New" });
    expect(await readBindings()).toEqual([
      { ...group, nickname: "new", target: edit.target },
    ]);
  });

  it("resolves saved numeric nicknames first and honors explicit targets", async () => {
    const id = group.target;
    await upsertBinding({ ...user, nickname: id });
    expect((await resolveLaunchQuery(id))?.url).toBe(dmUrl("ig.melody"));
    expect((await resolveLaunchQuery("#" + id))?.url).toBe(threadUrl(id));
    expect((await resolveLaunchQuery("@" + id))?.url).toBe(dmUrl(id));
  });
});
