import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Family } from "../types/catalog";
import { SYSTEM_FONTS_DIR, USER_FONTS_DIR } from "./install";
import type { LibraryEntry } from "./library";

/**
 * Where a family is installed, which decides what Return does on its tile:
 * - `library`: in our library; can be switched on and off, updated, removed.
 * - `system`: in ~/Library/Fonts or /Library/Fonts, where macOS keeps it always on. Files in
 *   ~/Library/Fonts can be moved into the library; /Library/Fonts needs admin rights, so not those.
 *   Files Homebrew put there are Homebrew's: moving them breaks its next upgrade or uninstall.
 */
export type InstallState =
  | {
      kind: "library";
      entry: LibraryEntry;
      /** Undefined when macOS hasn't reported on these files yet (the status check failed): unknown is not off. */
      active: boolean | undefined;
      outdated: boolean;
      /** Copies also in a macOS font folder: always on, so switching the library copy off doesn't remove the font. */
      strays: string[];
    }
  | { kind: "system"; files: string[]; movable: boolean; /** Casks that own these files. */ homebrew: string[] };

export type FontFile = { dir: string; name: string };

const FONT_FILE = /\.(ttf|otf|ttc|otc|dfont)$/i;

/** Every font file in the two macOS font folders (folders and other files are ignored). */
export function listSystemFonts(): FontFile[] {
  const files: FontFile[] = [];
  for (const dir of [USER_FONTS_DIR, SYSTEM_FONTS_DIR]) {
    try {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (d.isFile() && FONT_FILE.test(d.name)) files.push({ dir, name: d.name });
      }
    } catch {
      // an unreadable folder counts as empty
    }
  }
  return files;
}

/**
 * Google's filenames start with the family name minus spaces, then `-`, `_`, or `[`:
 * `InstrumentSans-VariableFont_wdth,wght.ttf`, `Geist[wght].ttf`. The delimiter keeps `Roboto` from matching
 * `RobotoFlex-…`. An underscore marks a width of the same family: `Roboto_Condensed-Bold.ttf` is in Roboto's own
 * download, while the family Roboto Condensed ships `RobotoCondensed-Bold.ttf`.
 * A heuristic: it reads names, not font metadata.
 */
export function matchesFamily(familyName: string, fileName: string): boolean {
  const prefix = familyName.replace(/\s+/g, "").toLowerCase();
  const name = fileName.toLowerCase();
  return name.startsWith(prefix) && ["-", "_", "["].includes(name[prefix.length]);
}

const DELIMITERS = new Set(["-", "_", "["]);

/**
 * The same matches as `matchesFamily`, for every family at once: each file is indexed under every prefix
 * that ends at a delimiter, so a family is one lookup instead of a scan of ~1,500 files.
 */
function indexByPrefix(files: FontFile[]): Map<string, FontFile[]> {
  const index = new Map<string, FontFile[]>();
  for (const file of files) {
    const name = file.name.toLowerCase();
    for (let i = 1; i < name.length; i++) {
      if (!DELIMITERS.has(name[i])) continue;
      const prefix = name.slice(0, i);
      const list = index.get(prefix);
      if (list) list.push(file);
      else index.set(prefix, [file]);
    }
  }
  return index;
}

export function computeInstallStates(
  families: Family[],
  entries: LibraryEntry[],
  active: Set<string>,
  systemFonts: FontFile[],
  /** Undefined when Homebrew's records couldn't be read: then nothing is offered for moving. */
  homebrew: Map<string, string> | undefined,
  /** Files macOS has reported on; `active` says nothing about the rest. Omitted: all of them. */
  known?: Set<string>,
): Map<string, InstallState> {
  const states = new Map<string, InstallState>();
  const index = indexByPrefix(systemFonts);
  const filesOf = (familyName: string) => index.get(familyName.replace(/\s+/g, "").toLowerCase()) ?? [];
  const byName = new Map(families.map((f) => [f.family, f]));

  // The library wins: a family we manage is shown as managed even if a stray copy sits in ~/Library/Fonts.
  for (const entry of entries) {
    const family = byName.get(entry.family);
    states.set(entry.family, {
      kind: "library",
      entry,
      active: !known || entry.files.some((f) => known.has(f)) ? entry.files.some((f) => active.has(f)) : undefined,
      outdated: Boolean(entry.lastModified && family && family.lastModified > entry.lastModified),
      strays: filesOf(entry.family).map((f) => join(f.dir, f.name)),
    });
  }

  for (const family of families) {
    if (states.has(family.family)) continue;
    const matches = filesOf(family.family);
    if (matches.length === 0) continue;
    const files = matches.map((f) => join(f.dir, f.name));
    const owners = [...new Set(files.flatMap((f) => homebrew?.get(f) ?? []))];
    states.set(family.family, {
      kind: "system",
      files,
      movable: homebrew !== undefined && owners.length === 0 && matches.every((f) => f.dir === USER_FONTS_DIR),
      homebrew: owners,
    });
  }
  return states;
}
