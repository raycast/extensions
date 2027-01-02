import { getPreferenceValues } from "@raycast/api";
import fs from "fs";
import path from "path";
import { parseExcludedFoldersPreferences } from "../api/preferences/preferences.service";
import { Note, Obsidian, ObsidianVault, Vault } from "../obsidian";
import { SearchNotePreferences } from "../utils/preferences";

/** A widget list shows at most 12 items */
export const MAX_WIDGET_NOTES = 12;

/** Raycast stops a widget run after 30 seconds, so give up on reading the vaults well before that */
export const LOAD_TIMEOUT_MS = 20_000;

export interface WidgetNote {
  /** Absolute path of the note, unique across vaults */
  id: string;
  title: string;
  path: string;
  /** Path of the note relative to its vault, e.g. `Folder1/note2.md` */
  relativePath: string;
  vault: ObsidianVault;
  bookmarked: boolean;
  lastModified: Date;
}

export type WidgetNotesResult =
  | { status: "ok"; notes: WidgetNote[]; vaults: ObsidianVault[] }
  | { status: "no-vault" }
  | { status: "error"; message: string };

function toWidgetNote(note: Note, vault: ObsidianVault, bookmarked: boolean): WidgetNote {
  return {
    id: note.path,
    title: note.title,
    path: note.path,
    relativePath: path.relative(vault.path, note.path),
    vault,
    bookmarked,
    lastModified: note.lastModified,
  };
}

/**
 * Bookmarked notes first (in the order of Obsidian's Bookmarks pane), then the most recently modified notes.
 * A bookmarked note is never listed twice.
 */
export function selectWidgetNotes(bookmarked: WidgetNote[], all: WidgetNote[], limit = MAX_WIDGET_NOTES): WidgetNote[] {
  const selected: WidgetNote[] = [];
  const seen = new Set<string>();

  for (const note of bookmarked) {
    if (seen.has(note.id)) continue;
    seen.add(note.id);
    selected.push({ ...note, bookmarked: true });
    if (selected.length >= limit) return selected;
  }

  // Break ties by path, so notes saved in the same second keep a stable order between refreshes
  const recent = [...all].sort(
    (a, b) => b.lastModified.getTime() - a.lastModified.getTime() || a.path.localeCompare(b.path)
  );
  for (const note of recent) {
    if (seen.has(note.id)) continue;
    seen.add(note.id);
    selected.push({ ...note, bookmarked: false });
    if (selected.length >= limit) break;
  }

  return selected;
}

/** Lists the vault's Markdown and Canvas files. Files deleted while the vault is read are skipped. */
async function listNotes(vaultPath: string, configFileName: string, excluded: string[]): Promise<Note[]> {
  const [markdown, canvases] = await Promise.all([
    Vault.getMarkdownFilePaths(vaultPath, configFileName, [...excluded]),
    Vault.getCanvasFilePaths(vaultPath, configFileName, [...excluded]),
  ]);
  return [...markdown, ...canvases].flatMap((filePath) => {
    try {
      const stats = fs.statSync(filePath);
      return [
        {
          title: path.basename(filePath, path.extname(filePath)),
          path: filePath,
          lastModified: stats.mtime,
          bookmarked: false,
        },
      ];
    } catch {
      return [];
    }
  });
}

async function loadVaultNotes(vault: ObsidianVault): Promise<{ bookmarked: WidgetNote[]; all: WidgetNote[] }> {
  const { configFileName, excludedFolders } = getPreferenceValues<SearchNotePreferences>();
  const excluded = parseExcludedFoldersPreferences(excludedFolders);
  // A vault folder that was moved or deleted is a read failure, not an empty vault
  await fs.promises.access(vault.path, fs.constants.R_OK);
  // A malformed bookmarks.json shouldn't hide the vault's recent notes
  const bookmarkedNotes = await Vault.getBookmarkedNotes(vault.path, configFileName, excluded).catch(() => []);
  const notes = await listNotes(vault.path, configFileName, excluded);
  return {
    bookmarked: bookmarkedNotes.map((note) => toWidgetNote(note, vault, true)),
    all: notes.map((note) => toWidgetNote(note, vault, false)),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function loadNotesFromVaults(): Promise<WidgetNotesResult> {
  let vaults: ObsidianVault[];
  try {
    vaults = await Obsidian.getVaultsFromPreferencesOrObsidianJson();
  } catch (error) {
    return { status: "error", message: errorMessage(error) };
  }
  vaults = vaults.filter((vault) => vault.path);

  if (vaults.length === 0) {
    return { status: "no-vault" };
  }

  const results = await Promise.allSettled(vaults.map((vault) => loadVaultNotes(vault)));
  const bookmarked: WidgetNote[] = [];
  const all: WidgetNote[] = [];
  const failures: unknown[] = [];

  for (const result of results) {
    if (result.status === "fulfilled") {
      bookmarked.push(...result.value.bookmarked);
      all.push(...result.value.all);
    } else {
      failures.push(result.reason);
    }
  }

  // Show the vaults that could be read; only fail the card when none could
  if (failures.length === vaults.length) {
    return { status: "error", message: errorMessage(failures[0]) };
  }

  return { status: "ok", notes: selectWidgetNotes(bookmarked, all), vaults };
}

/** Loads the notes for the widget from the vaults in preferences, or from Obsidian's own vault list. */
export async function loadWidgetNotes(timeoutMs = LOAD_TIMEOUT_MS): Promise<WidgetNotesResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<WidgetNotesResult>((resolve) => {
    timer = setTimeout(() => resolve({ status: "error", message: "Reading the vault took too long" }), timeoutMs);
  });
  try {
    return await Promise.race([loadNotesFromVaults(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
