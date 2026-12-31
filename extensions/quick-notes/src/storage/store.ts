// Reads and writes the extension's data files (quick-notes.json, tags.json, sync-state.json).
// Nothing in here touches Raycast, so it can be tested against a temporary folder.
import fs from "node:fs";
import path from "node:path";
import { stripBom } from "../lib/frontmatter";
import { legacyNoteId, newNoteId } from "../lib/ids";
import type { Note, PendingRemoval, SyncRecord, SyncState, Tag } from "../lib/types";
import { removeStaleTempFiles, sleepSync, withLock, writeFileAtomic } from "./atomic";

export interface StorePaths {
  dir: string;
  notes: string;
  tags: string;
  sync: string;
  lock: string;
  backups: string;
}

export const storePaths = (dir: string): StorePaths => ({
  dir,
  notes: path.join(dir, "quick-notes.json"),
  tags: path.join(dir, "tags.json"),
  sync: path.join(dir, "sync-state.json"),
  lock: path.join(dir, "quick-notes.lock"),
  backups: path.join(dir, "backups"),
});

const NOTES_FILE = "quick-notes.json";
const TAGS_FILE = "tags.json";
const PRE_UPGRADE = "pre-upgrade";
const DAILY_BACKUPS_KEPT = 7;
const LABELLED_BACKUPS_KEPT = 5;
// The copy taken before a restore or `Delete All Notes` is what undoes it, so none is thinned
// out in its first week, however many more are taken: looking through the backups by restoring
// one after another must not cost the notes that were there before the first.
const LABELLED_KEPT_MS = 7 * 24 * 60 * 60 * 1000;
const PRE_UPGRADE_KEPT_MS = 60 * 24 * 60 * 60 * 1000;

/** Thrown instead of writing when the notes file exists but cannot be understood. */
export class StoreUnreadableError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`Quick Notes can't read its notes file because ${reason}. Open View Notes to restore a backup.`);
    this.name = "StoreUnreadableError";
    this.reason = reason;
  }
}

export type FileRead =
  { state: "missing" } | { state: "ok"; text: string; value: unknown } | { state: "unreadable"; reason: string };

const readJsonOnce = (filePath: string): FileRead => {
  let text: string;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT"
      ? { state: "missing" }
      : { state: "unreadable", reason: `it could not be opened (${code ?? "unknown error"})` };
  }
  try {
    return { state: "ok", text, value: JSON.parse(stripBom(text)) };
  } catch {
    return { state: "unreadable", reason: text.trim() === "" ? "it is empty" : "it is not valid JSON" };
  }
};

const READ_ATTEMPTS = 3;
const READ_RETRY_MS = 25;

// A read can land in the middle of another command's write. Where a file is replaced in one
// step that cannot be seen. On Windows the file can be busy for a moment, or, when it could
// not be replaced and was written into instead, be empty or cut short. That passes within
// milliseconds, so a file is looked at again before it is called unreadable: a view would
// put the recovery screen in place of what is being typed, and a save would be refused.
export const readJson = (filePath: string, wait: (ms: number) => void = sleepSync): FileRead => {
  let read = readJsonOnce(filePath);
  for (let attempt = 1; read.state === "unreadable" && attempt < READ_ATTEMPTS; attempt++) {
    wait(READ_RETRY_MS);
    read = readJsonOnce(filePath);
  }
  return read;
};

const rawText = (read: FileRead): string | undefined => (read.state === "ok" ? read.text : undefined);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const storedDate = (value: unknown): string | undefined => {
  if (typeof value === "string" && !isNaN(new Date(value).getTime())) {
    return value;
  }
  if (typeof value === "number" && !isNaN(new Date(value).getTime())) {
    return new Date(value).toISOString();
  }
  return undefined;
};

const EPOCH = new Date(0).toISOString();

/**
 * Turns whatever is in quick-notes.json into notes the rest of the code can rely on.
 * Fields this version does not know are kept, and a note without an id gets one that is
 * the same every time the same file is loaded.
 */
export const normalizeNotes = (stored: unknown[]): Note[] => {
  const usedIds = new Set<string>();
  for (const raw of stored) {
    if (isObject(raw) && typeof raw.id === "string" && raw.id !== "") {
      usedIds.add(raw.id);
    }
  }

  const seenIds = new Set<string>();
  const occurrences = new Map<string, number>();
  const notes: Note[] = [];
  for (const raw of stored) {
    if (!isObject(raw)) {
      continue;
    }
    const title = typeof raw.title === "string" ? raw.title : raw.title == null ? "" : String(raw.title);
    const createdAt = storedDate(raw.createdAt) ?? storedDate(raw.updatedAt) ?? EPOCH;

    let id = typeof raw.id === "string" && raw.id !== "" && !seenIds.has(raw.id) ? raw.id : undefined;
    while (id === undefined) {
      const key = `${String(raw.createdAt ?? "")}\n${title}`;
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      const candidate = legacyNoteId(String(raw.createdAt ?? ""), title, occurrence);
      if (!usedIds.has(candidate) && !seenIds.has(candidate)) {
        id = candidate;
      }
    }
    seenIds.add(id);

    const note: Note = {
      ...raw,
      id,
      title,
      body: typeof raw.body === "string" ? raw.body : raw.body == null ? "" : String(raw.body),
      tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is string => typeof tag === "string") : [],
      is_draft: raw.is_draft === true,
      createdAt,
      updatedAt: storedDate(raw.updatedAt) ?? createdAt,
    };
    for (const key of ["icon", "summary"] as const) {
      if (typeof note[key] !== "string") {
        delete note[key];
      }
    }
    if (note.pinned !== true) {
      delete note.pinned;
    }
    notes.push(note);
  }
  return notes;
};

const normalizeTags = (stored: unknown): Tag[] =>
  Array.isArray(stored)
    ? stored
        .filter((raw): raw is Record<string, unknown> => isObject(raw) && typeof raw.name === "string")
        .map((raw) => ({ ...raw, name: raw.name as string, color: typeof raw.color === "string" ? raw.color : "" }))
    : [];

export const emptySyncState = (folder = ""): SyncState => ({ version: 1, folder, records: {}, removals: [] });

const isSyncRecord = (value: unknown): value is SyncRecord =>
  isObject(value) &&
  typeof value.file === "string" &&
  typeof value.fileHash === "string" &&
  typeof value.fileSem === "string" &&
  typeof value.noteHash === "string";

const isRemoval = (value: unknown): value is PendingRemoval =>
  isObject(value) &&
  typeof value.file === "string" &&
  typeof value.fileHash === "string" &&
  (value.note === undefined || typeof value.note === "string");

// The sync state only saves work; anything unexpected in it is dropped rather than trusted
const normalizeSyncState = (stored: unknown): SyncState => {
  if (!isObject(stored) || stored.version !== 1 || typeof stored.folder !== "string" || !isObject(stored.records)) {
    return emptySyncState();
  }
  const records: Record<string, SyncRecord> = {};
  for (const [id, record] of Object.entries(stored.records)) {
    if (isSyncRecord(record)) {
      records[id] = record;
    }
  }
  return {
    version: 1,
    folder: stored.folder,
    records,
    removals: Array.isArray(stored.removals) ? stored.removals.filter(isRemoval) : [],
  };
};

const notesFrom = (read: FileRead): Note[] => {
  if (read.state === "missing") {
    return [];
  }
  if (read.state === "unreadable") {
    throw new StoreUnreadableError(read.reason);
  }
  if (!Array.isArray(read.value)) {
    throw new StoreUnreadableError("it does not contain a list of notes");
  }
  return normalizeNotes(read.value);
};

const tagsFrom = (read: FileRead): Tag[] => (read.state === "ok" ? normalizeTags(read.value) : []);

const syncFrom = (read: FileRead): SyncState =>
  read.state === "ok" ? normalizeSyncState(read.value) : emptySyncState();

const toJson = (value: unknown): string => JSON.stringify(value, null, 2);

export interface StoreSnapshot {
  /** "unreadable" means the notes file exists but could not be understood; nothing may be saved. */
  status: "ok" | "unreadable";
  /** Why the notes file is unreadable, phrased to follow "because". */
  reason?: string;
  notes: Note[];
  tags: Tag[];
  /** Changes whenever either file changes on disk. */
  signature: string;
}

/** Loads notes and tags for display. Never writes. */
export const readStore = (paths: StorePaths): StoreSnapshot => {
  const notesFile = readJson(paths.notes);
  const tagsFile = readJson(paths.tags);
  const signature = `${rawText(notesFile) ?? notesFile.state}\u0000${rawText(tagsFile) ?? tagsFile.state}`;
  try {
    return { status: "ok", notes: notesFrom(notesFile), tags: tagsFrom(tagsFile), signature };
  } catch (error) {
    if (error instanceof StoreUnreadableError) {
      return { status: "unreadable", reason: error.reason, notes: [], tags: tagsFrom(tagsFile), signature };
    }
    throw error;
  }
};

/** Loads the sync state. Never writes. */
export const readSyncState = (paths: StorePaths): SyncState => syncFrom(readJson(paths.sync));

const pad = (value: number): string => String(value).padStart(2, "0");
const dayStamp = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeStamp = (date: Date): string =>
  `${dayStamp(date)}T${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;

const writeBackup = (paths: StorePaths, name: string, notesText?: string, tagsText?: string): void => {
  if (notesText === undefined && tagsText === undefined) {
    return;
  }
  const dir = path.join(paths.backups, name);
  fs.mkdirSync(dir, { recursive: true });
  // Written in one step each, so a copy that was cut short never stands where a whole one is expected
  if (notesText !== undefined) {
    writeFileAtomic(path.join(dir, NOTES_FILE), notesText);
  }
  if (tagsText !== undefined) {
    writeFileAtomic(path.join(dir, TAGS_FILE), tagsText);
  }
};

// A backup is there once one of its files is: a folder alone is a copy that never got made
const hasBackup = (paths: StorePaths, name: string): boolean =>
  [NOTES_FILE, TAGS_FILE].some((file) => fs.existsSync(path.join(paths.backups, name, file)));

const DAILY = /^\d{4}-\d{2}-\d{2}$/;
const LABELLED = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})/;

// When a labelled backup was taken, as its name says (`timeStamp` wrote it, in local time)
const labelledAt = (name: string): number => {
  const [year, month, day, hours, minutes, seconds] = (name.match(LABELLED) ?? []).slice(1).map(Number);
  return new Date(year, month - 1, day, hours, minutes, seconds).getTime();
};

const pruneBackups = (paths: StorePaths, now: Date): void => {
  const names = fs.readdirSync(paths.backups).sort();
  const expired = [
    ...names.filter((name) => DAILY.test(name)).slice(0, -DAILY_BACKUPS_KEPT),
    ...names
      .filter((name) => LABELLED.test(name))
      .slice(0, -LABELLED_BACKUPS_KEPT)
      .filter((name) => now.getTime() - labelledAt(name) > LABELLED_KEPT_MS),
  ];
  if (names.includes(PRE_UPGRADE)) {
    const age = now.getTime() - fs.statSync(path.join(paths.backups, PRE_UPGRADE)).mtimeMs;
    if (age > PRE_UPGRADE_KEPT_MS) {
      expired.push(PRE_UPGRADE);
    }
  }
  for (const name of expired) {
    fs.rmSync(path.join(paths.backups, name), { recursive: true, force: true });
  }
};

/**
 * Copies the data files aside before they are changed: once a day, once before this version
 * first changes notes written by an older one, and whenever a caller asks with a label.
 * A failed backup never blocks a save, except the labelled one of a change that counts on it.
 */
const backUp = (
  paths: StorePaths,
  notesFile: FileRead,
  tagsFile: FileRead,
  now: Date,
  label: string | undefined,
  required: boolean,
): void => {
  const notesText = rawText(notesFile);
  const tagsText = rawText(tagsFile);
  if (label && required) {
    try {
      writeBackup(paths, `${timeStamp(now)}-${label}`, notesText, tagsText);
    } catch (error) {
      throw new Error(
        `A backup could not be saved first, so nothing was changed (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }
  try {
    const writtenByOlderVersion =
      notesFile.state === "ok" &&
      Array.isArray(notesFile.value) &&
      notesFile.value.some((raw) => isObject(raw) && typeof raw.id !== "string");
    if (writtenByOlderVersion && !hasBackup(paths, PRE_UPGRADE)) {
      writeBackup(paths, PRE_UPGRADE, notesText, tagsText);
    }
    const today = dayStamp(now);
    const isFirstChangeToday = !hasBackup(paths, today);
    if (isFirstChangeToday) {
      writeBackup(paths, today, notesText, tagsText);
    }
    if (label && !required) {
      writeBackup(paths, `${timeStamp(now)}-${label}`, notesText, tagsText);
    }
    if (isFirstChangeToday || label) {
      if (fs.existsSync(paths.backups)) {
        pruneBackups(paths, now);
      }
      removeStaleTempFiles(paths.dir);
    }
  } catch (error) {
    console.error("Quick Notes could not write a backup:", error);
  }
};

/** True when the notes file is there but no notes can be read from it: what the views call unreadable. */
const cannotBeRead = (read: FileRead): boolean =>
  read.state === "unreadable" || (read.state === "ok" && !Array.isArray(read.value));

const keepAside = (filePath: string, now: Date): void => {
  const { dir, name, ext } = path.parse(filePath);
  let target = path.join(dir, `${name}.unreadable-${timeStamp(now)}${ext}`);
  for (let i = 2; fs.existsSync(target); i++) {
    target = path.join(dir, `${name}.unreadable-${timeStamp(now)}-${i}${ext}`);
  }
  fs.renameSync(filePath, target);
};

export interface Draft {
  notes: Note[];
  tags: Tag[];
  sync: SyncState;
}

export interface TransactOptions {
  /** Take an extra backup named after this before saving, e.g. ahead of deleting everything. */
  backupLabel?: string;
  /** The change is not saved unless that backup could be written: for a change that tells the user there is one. */
  backupRequired?: boolean;
  now?: Date;
}

const MAX_ATTEMPTS = 5;

/**
 * The only way the data files are changed. `fn` gets what is on disk right now and edits it;
 * whatever it changed is then written back in one go. Because the files are read inside the
 * lock, a change made by another command a moment ago is never overwritten by a stale copy.
 *
 * `fn` may run more than once and must not have effects of its own.
 */
export const transact = <T>(paths: StorePaths, fn: (draft: Draft) => T, options: TransactOptions = {}): T => {
  fs.mkdirSync(paths.dir, { recursive: true });
  return withLock(paths.lock, () => {
    for (let attempt = 1; ; attempt++) {
      const files = { notes: readJson(paths.notes), tags: readJson(paths.tags), sync: readJson(paths.sync) };
      const draft: Draft = { notes: notesFrom(files.notes), tags: tagsFrom(files.tags), sync: syncFrom(files.sync) };
      const before = { notes: toJson(draft.notes), tags: toJson(draft.tags), sync: toJson(draft.sync) };

      const result = fn(draft);

      const usedIds = new Set<string>();
      for (const note of draft.notes) {
        if (typeof note.id !== "string" || note.id === "" || usedIds.has(note.id)) {
          note.id = newNoteId();
        }
        usedIds.add(note.id);
      }
      const after = { notes: toJson(draft.notes), tags: toJson(draft.tags), sync: toJson(draft.sync) };
      const changed = {
        notes: after.notes !== before.notes,
        tags: after.tags !== before.tags,
        sync: after.sync !== before.sync,
      };
      if (!changed.notes && !changed.tags && !changed.sync) {
        return result;
      }

      // Normally impossible while holding the lock. If the lock could not be taken and someone
      // else saved in the meantime, start over from what they wrote.
      const movedOn = (["notes", "tags", "sync"] as const).some(
        (key) => rawText(readJson(paths[key])) !== rawText(files[key]),
      );
      if (movedOn && attempt < MAX_ATTEMPTS) {
        continue;
      }

      if (changed.notes || changed.tags) {
        backUp(
          paths,
          files.notes,
          files.tags,
          options.now ?? new Date(),
          options.backupLabel,
          options.backupRequired === true,
        );
      }
      if (changed.notes) {
        writeFileAtomic(paths.notes, after.notes);
      }
      if (changed.tags) {
        if (files.tags.state === "unreadable") {
          keepAside(paths.tags, options.now ?? new Date());
        }
        writeFileAtomic(paths.tags, after.tags);
      }
      if (changed.sync) {
        writeFileAtomic(paths.sync, after.sync);
      }
      return result;
    }
  });
};

export interface BackupInfo {
  /** Folder name under `backups`. */
  name: string;
  takenAt: Date;
  noteCount: number;
  /** What the copy was taken for: "pre-upgrade", or the label a caller gave it. Left out for the daily copy. */
  label?: string;
}

const labelOf = (name: string): string | undefined => {
  if (name === PRE_UPGRADE) {
    return PRE_UPGRADE;
  }
  const stamp = name.match(LABELLED);
  return stamp ? name.slice(stamp[0].length).replace(/^-/, "") || undefined : undefined;
};

/** Backups that hold a usable notes file, newest first. */
export const listBackups = (paths: StorePaths): BackupInfo[] => {
  let names: string[];
  try {
    // A backup is a folder; anything else lying there (a .DS_Store, say) is not looked into
    names = fs
      .readdirSync(paths.backups, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
  const backups: BackupInfo[] = [];
  for (const name of names) {
    const notesPath = path.join(paths.backups, name, NOTES_FILE);
    const read = readJson(notesPath);
    if (read.state !== "ok" || !Array.isArray(read.value)) {
      continue;
    }
    const label = labelOf(name);
    backups.push({
      name,
      takenAt: fs.statSync(notesPath).mtime,
      noteCount: normalizeNotes(read.value).length,
      ...(label === undefined ? {} : { label }),
    });
  }
  return backups.sort((a, b) => b.takenAt.getTime() - a.takenAt.getTime());
};

// The sync remembers which version of a note its Markdown file last agreed with, and takes a
// note that differs from that for an edit made in Raycast, to be written to the file. That
// holds only while the notes come from the ones it was remembered about. When those are gone
// unread and others take their place, a file may be the only copy of what was written last:
// with nothing remembered, a file that differs from its note is treated as changed, so a
// sync takes the file's text and keeps the note's in the Trash instead of overwriting the file.
const forgetSyncRecords = (paths: StorePaths): void => {
  const stored = readJson(paths.sync);
  if (stored.state !== "missing") {
    writeFileAtomic(paths.sync, toJson({ ...syncFrom(stored), records: {} }));
  }
};

/**
 * Puts a backup back in place of the current notes (and tags, if the backup has them).
 * What is being replaced is kept: an unreadable file is renamed, a readable one is backed up first.
 */
export const restoreBackup = (paths: StorePaths, name: string, now = new Date()): void => {
  withLock(paths.lock, () => {
    const source = path.join(paths.backups, name);
    const notesBackup = readJson(path.join(source, NOTES_FILE));
    if (notesBackup.state !== "ok" || !Array.isArray(notesBackup.value)) {
      throw new Error(`The backup "${name}" has no readable notes file.`);
    }
    const tagsBackup = readJson(path.join(source, TAGS_FILE));

    const notesFile = readJson(paths.notes);
    const tagsFile = readJson(paths.tags);
    if (notesFile.state !== "ok" || !Array.isArray(notesFile.value)) {
      // The notes that were there cannot be read, so the backup below holds no copy of them
      forgetSyncRecords(paths);
    }
    writeBackup(paths, `${timeStamp(now)}-before-restore`, rawText(notesFile), rawText(tagsFile));

    if (cannotBeRead(notesFile)) {
      keepAside(paths.notes, now);
    }
    writeFileAtomic(paths.notes, notesBackup.text);
    if (tagsBackup.state === "ok" && Array.isArray(tagsBackup.value)) {
      if (tagsFile.state === "unreadable") {
        keepAside(paths.tags, now);
      }
      writeFileAtomic(paths.tags, tagsBackup.text);
    }
    try {
      // The copy just taken is the newest, so it is among the ones that stay
      pruneBackups(paths, now);
    } catch {
      // The restore itself is done; old backups go the next time notes are saved
    }
  });
};

/** Sets an unreadable notes file aside (it is renamed, not deleted) and starts with no notes. */
export const startOver = (paths: StorePaths, now = new Date()): void => {
  withLock(paths.lock, () => {
    if (cannotBeRead(readJson(paths.notes))) {
      forgetSyncRecords(paths);
      keepAside(paths.notes, now);
      writeFileAtomic(paths.notes, toJson([]));
    }
  });
};
