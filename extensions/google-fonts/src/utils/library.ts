import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { trash } from "@raycast/api";
import type { Family } from "../types/catalog";
import { activeFiles, registerFonts, unregisterFonts } from "./coretext";
import { homebrewFonts } from "./homebrew";
import { errorText, tilde } from "./format";
import { download, fetchManifest, folderName, safeRelative } from "./install";
import { listSystemFonts, matchesFamily } from "./installState";
import { getLogger } from "./logger";

const log = getLogger("Library");

/**
 * The font library: one folder per family, activated by registering its files with CoreText.
 * Outside ~/Library/Fonts on purpose (macOS force-activates everything there, so nothing in it can
 * be switched off), and outside supportPath so an uninstall of the extension doesn't delete fonts
 * that are still registered.
 *
 * Folders whose names start with `.` (staging and update backups) are never read as families.
 */
export const LIBRARY_DIR = join(homedir(), "Library", "Application Support", "Google Fonts");
const MANIFEST = ".google-fonts.json";

export type LibraryEntry = {
  family: string;
  folder: string;
  /** Absolute paths of the font files that exist. */
  files: string[];
  /** Files the manifest lists that are no longer on disk. */
  missing: number;
  /** The catalog's `lastModified` when these files were downloaded; `""` for files moved in from ~/Library/Fonts. */
  lastModified: string;
  installedAt: string;
  bytes: number;
};

type ManifestFile = { family: string; lastModified: string; installedAt: string; files: string[] };

/** One library folder as an entry, or undefined if it has no readable manifest. */
function readFolder(folder: string): LibraryEntry | undefined {
  let m: ManifestFile;
  try {
    m = JSON.parse(readFileSync(join(folder, MANIFEST), "utf8")) as ManifestFile;
  } catch {
    return undefined;
  }
  if (typeof m.family !== "string" || !Array.isArray(m.files)) return undefined;
  const listed = m.files.map((f) => join(folder, basename(f)));
  const files: string[] = [];
  let bytes = 0;
  for (const f of listed) {
    try {
      bytes += statSync(f).size;
      files.push(f);
    } catch {
      // counted as missing
    }
  }
  return {
    family: m.family,
    folder,
    files,
    missing: listed.length - files.length,
    lastModified: m.lastModified ?? "",
    installedAt: m.installedAt,
    bytes,
  };
}

/** Every family in the library, damaged ones included, so they can still be removed. */
export function readLibrary(): LibraryEntry[] {
  let names: string[];
  try {
    names = readdirSync(LIBRARY_DIR);
  } catch {
    return [];
  }
  return names.flatMap((name) => (name.startsWith(".") ? [] : (readFolder(join(LIBRARY_DIR, name)) ?? [])));
}

/** One family's entry as it is on disk now: its own folder first, then a full read for a folder named otherwise. */
export function readEntry(family: string): LibraryEntry | undefined {
  const own = readFolder(join(LIBRARY_DIR, folderName(family)));
  return own?.family === family ? own : readLibrary().find((e) => e.family === family);
}

function writeManifest(folder: string, family: string, lastModified: string, files: string[]) {
  const manifest: ManifestFile = {
    family,
    lastModified,
    installedAt: new Date().toISOString(),
    files: files.map((f) => basename(f)),
  };
  writeFileSync(join(folder, MANIFEST), JSON.stringify(manifest, null, 2));
}

/** Download a family's top-level files (the variable fonts when it has them) into a hidden staging folder. */
async function stage(family: Family): Promise<{ staging: string; names: string[] }> {
  const manifest = await fetchManifest(family);
  const topLevel = manifest.fileRefs.filter((r) => !r.filename.includes("/"));
  const refs = (topLevel.length > 0 ? topLevel : manifest.fileRefs).map((r) => ({
    name: basename(safeRelative(r.filename)),
    url: r.url,
  }));
  const names = refs.map((r) => r.name);
  if (new Set(names).size !== names.length)
    throw new Error(`${family.family}'s download list has duplicate file names`);
  log.info(`Downloading ${family.family}`, { files: names });
  const data = await Promise.all(refs.map((r) => download(r.url)));
  log.debug(`Downloaded ${family.family}`, { bytes: data.reduce((n, b) => n + b.length, 0) });

  mkdirSync(LIBRARY_DIR, { recursive: true });
  const staging = join(LIBRARY_DIR, `.staging-${process.pid}-${Date.now()}`);
  try {
    mkdirSync(staging);
    refs.forEach((r, i) => writeFileSync(join(staging, r.name), data[i]));
    writeManifest(staging, family.family, family.lastModified, names);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  return { staging, names };
}

/**
 * The check before any family is switched on (installed or activated). A family already in a macOS
 * font folder is refused: the view may predate that copy (installed by Homebrew or Font Book while
 * Raycast stayed open), and CoreText would register a second copy without complaint. Read fresh.
 */
function refuseSystemCopy(family: string): void {
  const existing = listSystemFonts().find((f) => matchesFamily(family, f.name));
  if (existing) throw new Error(`${family} is already installed in ${tilde(existing.dir)}`);
}

/** Download into the library and activate. A failed download changes nothing. */
export async function installToLibrary(family: Family): Promise<void> {
  const { staging, names } = await stage(family);
  const folder = join(LIBRARY_DIR, folderName(family));
  try {
    refuseSystemCopy(family.family);
    if (existsSync(folder)) throw new Error(`${folder} already exists`);
    renameSync(staging, folder);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  log.info(`Installed ${family.family} into ${tilde(folder)}`, { files: names });
  try {
    await registerFonts(names.map((n) => join(folder, n)));
    log.info(`Activated ${family.family}`);
  } catch (error) {
    throw new Error(`Installed ${family.family}, but macOS couldn't activate it: ${errorText(error)}`);
  }
}

/**
 * Replace a family with Google's newer files, keeping it on or off as it was. The old folder is kept
 * as a hidden backup until the new files are in place (and active, if it was), and restored on failure.
 */
export async function updateInLibrary(family: Family, previous: LibraryEntry): Promise<void> {
  const { staging, names } = await stage(family);
  const backup = join(LIBRARY_DIR, `.backup-${process.pid}-${Date.now()}`);
  const files = names.map((n) => join(previous.folder, n));
  let wasActive = false;

  try {
    wasActive = (await activeFiles(previous.files)).size > 0;
    log.info(`Updating ${family.family}`, {
      from: previous.lastModified || "unknown",
      to: family.lastModified,
      wasActive,
      backup: tilde(backup),
    });
    if (wasActive) await unregisterFonts(previous.files);
    renameSync(previous.folder, backup);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    if (wasActive) {
      await registerFonts(previous.files).catch((e) => log.warn("Couldn't reactivate after a failed update", e));
    }
    throw error;
  }

  try {
    renameSync(staging, previous.folder);
    if (wasActive) await registerFonts(files);
  } catch (error) {
    try {
      if (wasActive) await unregisterFonts(files).catch(() => undefined);
      if (existsSync(previous.folder)) rmSync(previous.folder, { recursive: true, force: true });
      renameSync(backup, previous.folder);
      if (wasActive) await registerFonts(previous.files);
      log.warn(`Update of ${family.family} failed; restored the previous version`, error);
    } catch (restoreError) {
      log.error(`Update of ${family.family} failed and the restore failed too`, restoreError);
      throw new Error(
        `${errorText(error)}. Restoring the previous version also failed (${errorText(restoreError)}); it's at ${backup}`,
      );
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
    throw error;
  }

  log.info(`Updated ${family.family} to ${family.lastModified}`, { files: names, active: wasActive });
  // A backup that won't go to the Trash stays hidden and is never read as a family.
  await trash(backup).catch((e) => log.warn(`Couldn't move ${tilde(backup)} to the Trash`, e));
}

/**
 * Move a family's files out of ~/Library/Fonts into the library and activate them there, so they can be
 * switched off. On any failure, every file goes back where it was; a file that can't is named in the error.
 */
export async function moveIntoLibrary(family: string, files: string[]): Promise<void> {
  const folder = join(LIBRARY_DIR, folderName(family));
  if (existsSync(folder)) throw new Error(`${folder} already exists`);
  // Read fresh right before files move; an unreadable Caskroom throws, which stops the move.
  const homebrew = homebrewFonts();
  const cask = files.map((f) => homebrew.get(f)).find(Boolean);
  if (cask) throw new Error(`Homebrew manages these files (${cask})`);
  mkdirSync(folder, { recursive: true });
  const moved: [string, string][] = [];
  try {
    for (const source of files) {
      const target = join(folder, basename(source));
      renameSync(source, target);
      moved.push([source, target]);
      log.info(`Moved ${basename(source)} into the library`, { from: tilde(source), to: tilde(target) });
    }
    writeManifest(
      folder,
      family,
      "",
      moved.map(([, t]) => t),
    );
    await registerFonts(moved.map(([, t]) => t));
    log.info(`Moved ${family} into the library and activated it`, { folder: tilde(folder), files: moved.length });
  } catch (error) {
    log.warn(`Moving ${family} failed; moving files back`, error);
    await unregisterFonts(moved.map(([, t]) => t)).catch(() => undefined);
    const stranded: string[] = [];
    for (const [source, target] of moved.reverse()) {
      try {
        renameSync(target, source);
      } catch {
        stranded.push(target);
      }
    }
    if (stranded.length > 0) {
      throw new Error(`${errorText(error)}. These files couldn't be moved back: ${stranded.join(", ")}`);
    }
    rmSync(folder, { recursive: true, force: true });
    throw error;
  }
}

export async function activateEntry(entry: LibraryEntry): Promise<void> {
  if (entry.files.length === 0) throw new Error(`${entry.family}'s files are missing from ${entry.folder}`);
  refuseSystemCopy(entry.family);
  await registerFonts(entry.files);
  log.info(`Activated ${entry.family}`, { files: entry.files.length });
}

export async function deactivateEntry(entry: LibraryEntry): Promise<void> {
  await unregisterFonts(entry.files);
  log.info(`Deactivated ${entry.family}`, { files: entry.files.length });
}

/** Deactivate, then move the family's folder to the Trash (recoverable from there). */
export async function removeEntry(entry: LibraryEntry): Promise<void> {
  await unregisterFonts(entry.files);
  await trash(entry.folder);
  log.info(`Uninstalled ${entry.family}; moved ${tilde(entry.folder)} to the Trash`);
}
