import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import { homedir } from "os";
import path from "path";
import { createTempVault } from "./helpers/createTemporaryVault";
import { Obsidian, ObsidianVault } from "@/obsidian";
import { loadWidgetNotes, selectWidgetNotes, WidgetNote, MAX_WIDGET_NOTES } from "../widgets/notes-data";

const preferences = vi.hoisted(() => ({ vaultPath: "", excludedFolders: "", configFileName: ".obsidian" }));

vi.mock("@raycast/api", () => ({
  getPreferenceValues: () => preferences,
}));

function widgetNote(id: string, modified: number, bookmarked = false): WidgetNote {
  return {
    id,
    title: path.basename(id, ".md"),
    path: id,
    relativePath: id,
    vault: { name: "Vault", key: "/vault", path: "/vault" },
    bookmarked,
    lastModified: new Date(modified),
  };
}

describe("selectWidgetNotes", () => {
  it("lists bookmarked notes first, then the most recently modified notes", () => {
    const bookmarked = [widgetNote("/vault/b.md", 1, true)];
    const all = [widgetNote("/vault/old.md", 10), widgetNote("/vault/new.md", 30), widgetNote("/vault/mid.md", 20)];

    expect(selectWidgetNotes(bookmarked, all).map((note) => note.id)).toEqual([
      "/vault/b.md",
      "/vault/new.md",
      "/vault/mid.md",
      "/vault/old.md",
    ]);
  });

  it("doesn't list a bookmarked note twice", () => {
    const bookmarked = [widgetNote("/vault/a.md", 1, true), widgetNote("/vault/a.md", 1, true)];
    const all = [widgetNote("/vault/a.md", 1), widgetNote("/vault/b.md", 2)];

    const notes = selectWidgetNotes(bookmarked, all);
    expect(notes.map((note) => note.id)).toEqual(["/vault/a.md", "/vault/b.md"]);
    expect(notes[0].bookmarked).toBe(true);
  });

  it("keeps notes with the same modified time in a stable order", () => {
    const all = [widgetNote("/vault/c.md", 5), widgetNote("/vault/a.md", 5), widgetNote("/vault/b.md", 9)];

    expect(selectWidgetNotes([], all).map((note) => note.id)).toEqual(["/vault/b.md", "/vault/a.md", "/vault/c.md"]);
    expect(selectWidgetNotes([], [...all].reverse()).map((note) => note.id)).toEqual([
      "/vault/b.md",
      "/vault/a.md",
      "/vault/c.md",
    ]);
  });

  it("returns at most 12 notes", () => {
    const all = Array.from({ length: 20 }, (_, i) => widgetNote(`/vault/note${i}.md`, i));

    expect(selectWidgetNotes([], all)).toHaveLength(MAX_WIDGET_NOTES);
  });
});

describe("loadWidgetNotes", () => {
  let tempVault: ObsidianVault;
  let cleanup: () => void;
  let paths: Record<string, string>;

  beforeEach(() => {
    const result = createTempVault({ withBookmarks: true });
    tempVault = result.vault;
    cleanup = result.cleanup;
    paths = result.paths;
    preferences.vaultPath = tempVault.path;
    preferences.excludedFolders = "";
  });

  afterEach(() => {
    cleanup();
  });

  it("loads bookmarked notes in bookmark order, followed by recent notes", async () => {
    const recentPath = path.join(tempVault.path, "recent.md");
    fs.writeFileSync(recentPath, "# Recent");
    const now = Date.now() / 1000;
    fs.utimesSync(paths.note1Path, now - 300, now - 300);
    fs.utimesSync(paths.note2Path, now - 200, now - 200);
    fs.utimesSync(recentPath, now - 10, now - 10);

    const result = await loadWidgetNotes();

    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.vaults.map((vault) => vault.path)).toEqual([tempVault.path]);
    expect(result.notes.map((note) => note.relativePath)).toEqual(["note1.md", "Folder1/note2.md", "recent.md"]);
    expect(result.notes.map((note) => note.bookmarked)).toEqual([true, true, false]);
    expect(result.notes[0].id).toBe(paths.note1Path);
    expect(new Set(result.notes.map((note) => note.id)).size).toBe(result.notes.length);
  });

  it("still shows recent notes when bookmarks.json is malformed", async () => {
    fs.writeFileSync(path.join(tempVault.path, ".obsidian", "bookmarks.json"), "{ not json");

    const result = await loadWidgetNotes();

    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.notes.map((note) => note.title).sort()).toEqual(["note1", "note2"]);
    expect(result.notes.every((note) => !note.bookmarked)).toBe(true);
  });

  it("reports that no vault was found when no vault is configured", async () => {
    preferences.vaultPath = "";
    const obsidianJson = path.join(homedir(), "Library", "Application Support", "obsidian", "obsidian.json");
    if (fs.existsSync(obsidianJson)) return;

    const result = await loadWidgetNotes();

    expect(result).toEqual({ status: "no-vault" });
  });

  it("skips bookmarked notes that were deleted and notes in the trash", async () => {
    fs.rmSync(paths.note1Path);
    fs.mkdirSync(path.join(tempVault.path, ".trash"));
    fs.writeFileSync(path.join(tempVault.path, ".trash", "trashed.md"), "# Trashed");

    const result = await loadWidgetNotes();

    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.notes.map((note) => note.relativePath)).toEqual(["Folder1/note2.md"]);
    expect(result.notes[0].bookmarked).toBe(true);
  });

  it("reports an unreadable vault as an error instead of an empty vault", async () => {
    // Root can read any folder, so the permission check can't fail there
    if (process.getuid?.() === 0) return;
    fs.chmodSync(tempVault.path, 0o000);
    try {
      const result = await loadWidgetNotes();
      expect(result.status).toBe("error");
    } finally {
      fs.chmodSync(tempVault.path, 0o755);
    }
  });

  it("reports an error when reading the vaults takes too long", async () => {
    const spy = vi
      .spyOn(Obsidian, "getVaultsFromPreferencesOrObsidianJson")
      .mockReturnValue(new Promise<ObsidianVault[]>(() => undefined));
    try {
      const result = await loadWidgetNotes(10);
      expect(result).toEqual({ status: "error", message: "Reading the vault took too long" });
    } finally {
      spy.mockRestore();
    }
  });
});
