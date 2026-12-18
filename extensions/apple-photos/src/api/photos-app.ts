import { runAppleScript } from "@raycast/utils";
import { isAbsolute } from "path";

import { albumId, albumName, isMediaItemId, parseAlbumIds, parseMediaItemIds } from "./model";

/** Photos itself, for actions that open it without asking it anything. */
export const PHOTOS_APP = "/System/Applications/Photos.app";

/** macOS refused Raycast the right to control Photos (System Settings › Privacy & Security › Automation). */
export class PhotosAutomationError extends Error {
  constructor() {
    super("Raycast may not control Photos. Allow it in System Settings › Privacy & Security › Automation.");
    this.name = "PhotosAutomationError";
  }
}

/** Photos has no item or album by that id: deleted meanwhile, or Photos is showing another library. */
export class PhotosItemMissingError extends Error {
  constructor() {
    super("Photos doesn't have it anymore: it may have been deleted, or Photos is showing another library.");
    this.name = "PhotosItemMissingError";
  }
}

/** Runs a script on Photos with its values as `argv`, so no text a person typed becomes script. */
async function tellPhotos(script: string, args: string[], options: { timeout: number; signal?: AbortSignal }) {
  try {
    // AppleScript's own notation, not the display form: what the code parses stays unambiguous.
    return await runAppleScript(script, args, { humanReadableOutput: false, ...options });
  } catch (error) {
    const detail = `${(error as { stderr?: string }).stderr ?? ""} ${error instanceof Error ? error.message : ""}`;
    if (/-1743|not authori[sz]ed to send apple events/i.test(detail)) throw new PhotosAutomationError();
    if (/\(-1728\)/.test(detail)) throw new PhotosItemMissingError();
    throw error;
  }
}

/**
 * Photos' own search, the one its Search field runs: scenes, people, places, text in the image,
 * media types and its semantic matches, in the language Photos runs in. Returns the matching
 * UUIDs; Photos opens in the background if it isn't running, which takes a few seconds.
 */
export async function searchPhotos(text: string, signal?: AbortSignal): Promise<string[]> {
  const output = await tellPhotos(
    `on run argv
      tell application "Photos" to return search for (item 1 of argv)
    end run`,
    [text],
    { timeout: 60000, signal },
  );
  return parseMediaItemIds(output);
}

/** How long Photos may take over an export or an import: rendering a long video takes minutes. */
const LONG_WORK_SECONDS = 600;
/** The script's own limit, plus the moment osascript takes to start and to answer. */
export const LONG_WORK_MS = (LONG_WORK_SECONDS + 10) * 1000;

/** Exports one item into a folder: its original files, or the version Photos renders with its edits. */
export function exportCall(id: string, folder: string, originals: boolean): ScriptCall {
  if (!isAbsolute(folder)) throw new Error("Not a folder to export to");
  return {
    script: `on run argv
      set destination to POSIX file (item 2 of argv)
      tell application "Photos"
        with timeout of ${LONG_WORK_SECONDS} seconds
          export {media item id (item 1 of argv)} to destination ${originals ? "with" : "without"} using originals
        end timeout
      end tell
    end run`,
    args: [id, folder],
  };
}

export async function exportFromPhotos(id: string, folder: string, originals: boolean, signal?: AbortSignal) {
  const { script, args } = exportCall(id, folder, originals);
  await tellPhotos(script, args, { timeout: LONG_WORK_MS, signal });
}

/** Shows the item in Photos and brings Photos to the front. */
export async function revealInPhotos(id: string) {
  await tellPhotos(
    `on run argv
      tell application "Photos"
        spotlight media item id (item 1 of argv)
        activate
      end tell
    end run`,
    [id],
    { timeout: 30000 },
  );
}

/**
 * A script and the values it reads from `argv`. The script is fixed text: an album's name, a path
 * or an id reaches Photos only as a value, so none of them can quote its way into the script.
 */
export type ScriptCall = { script: string; args: string[] };

function mediaItemId(id: string): string {
  if (!isMediaItemId(id)) throw new Error("Not a Photos item");
  return id;
}

/** Makes the item a favorite or not (Photos' `favorite` property), then reads it back. */
export function favoriteCall(id: string, favorite: boolean): ScriptCall {
  return {
    script: `on run argv
      tell application "Photos"
        set favorite of media item id (item 1 of argv) to ((item 2 of argv) is "true")
        return favorite of media item id (item 1 of argv)
      end tell
    end run`,
    args: [mediaItemId(id), String(favorite)],
  };
}

/** Adds the item to one of the user's albums, by the album's UUID. */
export function addToAlbumCall(id: string, albumUuid: string): ScriptCall {
  return {
    script: `on run argv
      tell application "Photos" to add {media item id (item 1 of argv)} to album id (item 2 of argv)
    end run`,
    args: [mediaItemId(id), albumId(albumUuid)],
  };
}

/** Makes a new album and adds the item to it; returns the album's id. */
export function newAlbumCall(id: string, name: string): ScriptCall {
  return {
    script: `on run argv
      tell application "Photos"
        set newAlbum to make new album named (item 2 of argv)
        add {media item id (item 1 of argv)} to newAlbum
        return id of newAlbum
      end tell
    end run`,
    args: [mediaItemId(id), albumName(name)],
  };
}

/**
 * Where imported items go besides the library, as the script reads it: nowhere else, one of the
 * user's albums by its id, or a new album by its name.
 */
export type ImportTarget = { mode: "none" | "album" | "new"; target: string };

/** The import form's album choice (`none`, `new`, or an album's UUID) as a target, once. */
export function importTarget(choice: string, newName: string): ImportTarget {
  if (choice === "none") return { mode: "none", target: "" };
  if (choice === "new") return { mode: "new", target: albumName(newName) };
  return { mode: "album", target: albumId(choice) };
}

export type ImportOptions = ImportTarget & {
  /** Photos imports an item it already has without asking (`skip check duplicates`). */
  skipDuplicateCheck: boolean;
};

/**
 * Imports files into the library (`import`), into an album (`into`) when one is chosen. A new
 * album is made only once something was imported, so a refused import leaves no empty album.
 * Photos checks for duplicates unless told to skip it, and asks in its own window when it finds one.
 */
export function importCall(files: string[], { mode, target, skipDuplicateCheck }: ImportOptions): ScriptCall {
  if (files.length === 0) throw new Error("Nothing to import");
  if (files.some((file) => !isAbsolute(file))) throw new Error("Not a file to import");
  return {
    script: `on run argv
      set skipCheck to (item 1 of argv) is "true"
      set albumMode to item 2 of argv
      set albumTarget to item 3 of argv
      set importFiles to {}
      repeat with i from 4 to count of argv
        set end of importFiles to POSIX file (item i of argv)
      end repeat
      tell application "Photos"
        with timeout of ${LONG_WORK_SECONDS} seconds
          if albumMode is "album" then
            set imported to import importFiles into album id albumTarget skip check duplicates skipCheck
          else
            set imported to import importFiles skip check duplicates skipCheck
          end if
        end timeout
        if imported is missing value then set imported to {}
        set madeAlbum to ""
        if albumMode is "new" and imported is not {} then
          set newAlbum to make new album named albumTarget
          add imported to newAlbum
          set madeAlbum to id of newAlbum
        end if
      end tell
      return {madeAlbum, imported}
    end run`,
    args: [String(skipDuplicateCheck), mode, target, ...files],
  };
}

/** Sets whether the item is a favorite, and fails unless Photos then says it is. */
export async function setFavorite(id: string, favorite: boolean) {
  const { script, args } = favoriteCall(id, favorite);
  const now = (await tellPhotos(script, args, { timeout: 60000 })).trim() === "true";
  if (now !== favorite) throw new Error("Photos didn't change the item");
}

/** Adds the item to one of the user's albums. */
export async function addToAlbum(id: string, albumUuid: string) {
  const { script, args } = addToAlbumCall(id, albumUuid);
  await tellPhotos(script, args, { timeout: 60000 });
}

/** A new album's UUID from the script's answer, `"<uuid>/L0/040"`; empty when there is none. */
export const parseAlbumId = (output: string): string => parseAlbumIds(output)[0] ?? "";

/** Makes a new album named `name` with the item in it; resolves to the album's UUID. */
export async function addToNewAlbum(id: string, name: string): Promise<string> {
  const { script, args } = newAlbumCall(id, name);
  return parseAlbumId(await tellPhotos(script, args, { timeout: 60000 }));
}

/** What an import did: the items Photos imported, and the album it made for them, if it made one. */
export type ImportResult = { items: string[]; album?: string };

/** An import's answer, `<album id>, media item id <id>, …`, the album id empty when none was made. */
export function parseImportResult(output: string): ImportResult {
  return { items: parseMediaItemIds(output), album: parseAlbumIds(output)[0] };
}

/** Imports files into Photos: the UUIDs of the items it added (none when it added nothing), and the album it made. */
export async function importIntoPhotos(files: string[], options: ImportOptions): Promise<ImportResult> {
  const { script, args } = importCall(files, options);
  // The script waits up to 10 minutes for Photos: large videos, or a person answering Photos' question about a duplicate.
  return parseImportResult(await tellPhotos(script, args, { timeout: LONG_WORK_MS }));
}
