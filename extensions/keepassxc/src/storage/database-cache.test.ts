import fs from "fs";
import path from "path";
import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createEntry } from "../../test/support/factories";
import { exportXml } from "../keepassxc/cli";
import { parseXmlEntries } from "../keepassxc/xml-entries-parser";
import {
  cachePasswords,
  deleteDatabaseCache,
  deleteLegacyCache,
  deletePassword,
  loadDatabase,
  loadEntriesCache,
  loadPasswords,
  refreshEntriesCache,
} from "./database-cache";
import { showStorageError } from "./local-storage";
import { loadPinnedIdsCache, savePinnedIds } from "./pin-loader";

vi.mock("@raycast/api", async () => ({
  LocalStorage: (await import("../../test/support/local-storage")).createLocalStorage(),
}));
// the CLI is tested on its own: the export returns the XML the fake database is built from
vi.mock("../keepassxc/cli", () => ({ exportXml: vi.fn() }));
vi.mock("./local-storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./local-storage")>()),
  showStorageError: vi.fn(),
}));

const XML = fs.readFileSync(path.join(__dirname, "../../test/fixtures/test-database.xml"), "utf8");
const DATABASE = { name: "test", path: "/test.kdbx", keyFile: "", hasPassword: true };

beforeEach(async () => {
  await LocalStorage.clear();
  vi.clearAllMocks();
});

describe("cachePasswords", () => {
  it("keeps the other cached passwords", async () => {
    await cachePasswords({ "/a.kdbx": "a" });
    await cachePasswords({ "/b.kdbx": "b" });
    expect(await loadPasswords()).toEqual({ "/a.kdbx": "a", "/b.kdbx": "b" });
  });
});

describe("loadPasswords", () => {
  it("returns no password when the cache can't be read", async () => {
    await LocalStorage.setItem("passwords", "not JSON");
    expect(await loadPasswords()).toEqual({});
  });
});

describe("deletePassword", () => {
  it("removes only the password of the database", async () => {
    await cachePasswords({ "/a.kdbx": "a", "/b.kdbx": "b" });
    await deletePassword("/a.kdbx");
    expect(await loadPasswords()).toEqual({ "/b.kdbx": "b" });
  });
});

describe("password cache writes", () => {
  it("keeps every change when they run at the same time", async () => {
    await cachePasswords({ "/a.kdbx": "a", "/b.kdbx": "b" });
    await Promise.all([deletePassword("/a.kdbx"), deletePassword("/b.kdbx")]);
    expect(await loadPasswords()).toEqual({});
    await cachePasswords({ "/a.kdbx": "a" });
    await Promise.all([cachePasswords({ "/c.kdbx": "c" }), deletePassword("/a.kdbx")]);
    expect(await loadPasswords()).toEqual({ "/c.kdbx": "c" });
  });

  it("still makes the next changes after one fails", async () => {
    vi.mocked(LocalStorage.setItem).mockRejectedValueOnce(new Error("LocalStorage unavailable"));
    const failed = cachePasswords({ "/a.kdbx": "a" });
    const next = cachePasswords({ "/b.kdbx": "b" });
    await expect(failed).rejects.toThrow("LocalStorage unavailable");
    await next;
    expect(await loadPasswords()).toEqual({ "/b.kdbx": "b" });
  });
});

describe("loadEntriesCache", () => {
  it("returns the cached entries", async () => {
    const entries = [createEntry({ title: "GitHub" })];
    await LocalStorage.setItem("entries_/a.kdbx", JSON.stringify(entries));
    expect(await loadEntriesCache("/a.kdbx")).toEqual(entries);
  });

  it("ignores the entries cached as arrays by the previous versions", async () => {
    await LocalStorage.setItem("entries_/a.kdbx", JSON.stringify([["", "GitHub", "jane"]]));
    expect(await loadEntriesCache("/a.kdbx")).toEqual([]);
  });
});

describe("refreshEntriesCache", () => {
  it("caches the entries of the database", async () => {
    vi.mocked(exportXml).mockResolvedValue(XML);
    const entries = await refreshEntriesCache(DATABASE, "test");
    expect(entries.length).toBeGreaterThan(0);
    expect(await loadEntriesCache(DATABASE.path)).toEqual(entries);
  });

  it("removes the cached entries when the database can't be read", async () => {
    await LocalStorage.setItem(`entries_${DATABASE.path}`, JSON.stringify([createEntry({ title: "GitHub" })]));
    vi.mocked(exportXml).mockRejectedValue(new Error("Database not found"));
    await expect(refreshEntriesCache(DATABASE, "test")).rejects.toThrow("Database not found");
    expect(await loadEntriesCache(DATABASE.path)).toEqual([]);
  });
});

describe("deleteDatabaseCache", () => {
  it("removes the password, the entries and the pins of the database only", async () => {
    const entries = [createEntry({ title: "GitHub" })];
    for (const path of ["/a.kdbx", "/b.kdbx"]) {
      await cachePasswords({ [path]: path });
      await LocalStorage.setItem(`entries_${path}`, JSON.stringify(entries));
      await savePinnedIds(path, new Set(["|GitHub|"]));
    }
    await deleteDatabaseCache("/a.kdbx");
    expect(await loadPasswords()).toEqual({ "/b.kdbx": "/b.kdbx" });
    expect(await loadEntriesCache("/a.kdbx")).toEqual([]);
    expect(await loadEntriesCache("/b.kdbx")).toEqual(entries);
    expect(await loadPinnedIdsCache("/a.kdbx")).toEqual(new Set());
    expect(await loadPinnedIdsCache("/b.kdbx")).toEqual(new Set(["|GitHub|"]));
  });
});

describe("deleteLegacyCache", () => {
  it("removes the cache of the versions handling a single database", async () => {
    for (const key of ["databasePassword", "keyFile", "entries"]) await LocalStorage.setItem(key, "legacy");
    await cachePasswords({ "/a.kdbx": "a" });
    deleteLegacyCache();
    for (const key of ["databasePassword", "keyFile", "entries"])
      expect(await LocalStorage.getItem(key)).toBeUndefined();
    expect(await loadPasswords()).toEqual({ "/a.kdbx": "a" });
  });
});

describe("loadDatabase", () => {
  const load = (onPinnedIds: (pinnedIds: Set<string>) => void = () => {}) => {
    const loadedEntries: unknown[] = [];
    const promise = loadDatabase(DATABASE, "test", (entries) => loadedEntries.push(entries), onPinnedIds);
    return { promise, loadedEntries };
  };

  it("loads the cached entries, then the refreshed ones", async () => {
    const cached = [createEntry({ title: "GitHub" })];
    await LocalStorage.setItem(`entries_${DATABASE.path}`, JSON.stringify(cached));
    vi.mocked(exportXml).mockResolvedValue(XML);
    const { promise, loadedEntries } = load();
    await promise;
    expect(loadedEntries).toHaveLength(2);
    expect(loadedEntries[0]).toEqual(cached);
    expect(loadedEntries[1]).toEqual(await loadEntriesCache(DATABASE.path));
  });

  it("keeps a pin saved during the refresh", async () => {
    let finishExport: (xml: string) => void = () => {};
    vi.mocked(exportXml).mockReturnValue(new Promise((resolve) => (finishExport = resolve)));
    const pinnedIds: Set<string>[] = [];
    const { promise } = load((ids) => pinnedIds.push(ids));
    await vi.waitFor(() => expect(exportXml).toHaveBeenCalled());
    // pinned by the user while the database is exported
    const pinnedId = parseXmlEntries(XML)[0].uuid;
    await savePinnedIds(DATABASE.path, new Set([pinnedId]));
    finishExport(XML);
    await promise;
    expect(pinnedIds.at(-1)).toEqual(new Set([pinnedId]));
    expect(await loadPinnedIdsCache(DATABASE.path)).toEqual(new Set([pinnedId]));
  });

  it("still refreshes the entries when the cache can't be read", async () => {
    const error = new Error("LocalStorage unavailable");
    vi.mocked(LocalStorage.getItem).mockRejectedValueOnce(error);
    vi.mocked(exportXml).mockResolvedValue(XML);
    const { promise, loadedEntries } = load();
    await expect(promise).resolves.toBeUndefined();
    expect(showStorageError).toHaveBeenCalledWith(error);
    expect(loadedEntries.at(-1)).toEqual(await loadEntriesCache(DATABASE.path));
  });

  it("still loads the refreshed entries when the pins can't be cleaned", async () => {
    const error = new Error("LocalStorage unavailable");
    // the read failing is the one of the pins, after the refresh
    vi.mocked(exportXml).mockImplementation(async () => {
      vi.mocked(LocalStorage.getItem).mockRejectedValueOnce(error);
      return XML;
    });
    const { promise, loadedEntries } = load();
    await expect(promise).resolves.toBeUndefined();
    expect(showStorageError).toHaveBeenCalledWith(error);
    expect(loadedEntries.at(-1)).toEqual(await loadEntriesCache(DATABASE.path));
  });

  it("rejects with the CLI error when the database can't be read", async () => {
    vi.mocked(exportXml).mockRejectedValue(new Error("Invalid credentials"));
    await expect(load().promise).rejects.toThrow("Invalid credentials");
    expect(showStorageError).not.toHaveBeenCalled();
  });
});
