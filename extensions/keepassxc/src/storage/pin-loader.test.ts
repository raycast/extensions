import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createEntry } from "../../test/support/factories";
import { cleanPinnedIds, loadPinnedIdsCache } from "./pin-loader";

vi.mock("@raycast/api", async () => ({
  LocalStorage: (await import("../../test/support/local-storage")).createLocalStorage(),
}));

const DATABASE = "/database.kdbx";
const entry = createEntry({ uuid: "0a1b", group: "Work", title: "GitHub" });

beforeEach(async () => {
  await LocalStorage.clear();
  vi.clearAllMocks();
});

describe("loadPinnedIdsCache", () => {
  it("returns no IDs when none are stored", async () => {
    expect(await loadPinnedIdsCache(DATABASE)).toEqual(new Set());
  });

  it("returns no IDs when the stored ones can't be read", async () => {
    await LocalStorage.setItem(`pinnedEntries_${DATABASE}`, '["Work|GitHub|"');
    expect(await loadPinnedIdsCache(DATABASE)).toEqual(new Set());
  });
});

describe("cleanPinnedIds", () => {
  it("removes and saves the IDs of the deleted entries", async () => {
    const cleaned = await cleanPinnedIds(DATABASE, [entry], new Set([entry.uuid, "2c3d"]));
    expect(cleaned).toEqual(new Set([entry.uuid]));
    expect(await loadPinnedIdsCache(DATABASE)).toEqual(cleaned);
  });

  it("doesn't save when no entry is deleted", async () => {
    await cleanPinnedIds(DATABASE, [entry], new Set([entry.uuid]));
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
  });

  it("migrates and saves the IDs of the previous versions (folder, title and username)", async () => {
    const cleaned = await cleanPinnedIds(DATABASE, [entry], new Set(["Work|GitHub|"]));
    expect(cleaned).toEqual(new Set([entry.uuid]));
    expect(await loadPinnedIdsCache(DATABASE)).toEqual(cleaned);
  });

  it("tells apart the entries with the same group, title and username", async () => {
    const lookalike = { ...entry, uuid: "4e5f" };
    expect(await cleanPinnedIds(DATABASE, [entry, lookalike], new Set([lookalike.uuid]))).toEqual(
      new Set([lookalike.uuid]),
    );
  });
});
