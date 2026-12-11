// Carries out what `planSync` decides against the real folder and data files.
// Nothing in here touches Raycast: the folder, the data paths and the Trash are passed in.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  allocateFileNames,
  fileBaseName,
  fileNameKey,
  isCaseSensitiveListing,
  labelledFileName,
  slugFileName,
} from "../lib/filenames";
import { serializeNoteToMarkdown } from "../lib/frontmatter";
import { hashText, newNoteId } from "../lib/ids";
import { noteHash, planSync } from "../lib/sync-plan";
import type { DeletedNote, FolderFile, PlannedRemoval, PlannedWrite, SyncPlan } from "../lib/sync-plan";
import type { Note, PendingRemoval, SyncRecord, SyncState } from "../lib/types";
import { emptySyncState, readStore, readSyncState, StoreUnreadableError, transact } from "./store";
import type { Draft, StorePaths } from "./store";

export type { DeletedNote } from "../lib/sync-plan";

export interface FolderEnv {
  paths: StorePaths;
  folder: string;
  /** Moves files to the Trash; rejects when it cannot. Files are never removed any other way. */
  trash: (filePaths: string[]) => Promise<void>;
  /** Color for a tag found in a file that is not in the tag list yet. */
  tagColor: () => string;
  platform?: NodeJS.Platform;
  now?: () => Date;
  newId?: () => string;
}

/** The folder from the preferences does not exist or is not a folder (an unplugged drive, for example). */
export class FolderUnavailableError extends Error {
  readonly folder: string;
  constructor(folder: string) {
    super(`Invalid Folder: ${folder}`);
    this.name = "FolderUnavailableError";
    this.folder = folder;
  }
}

export interface FolderReport {
  /** Notes created from files. */
  imported: number;
  /** Notes updated from their files. */
  updated: number;
  /** Files created or rewritten. */
  written: number;
  /** Files moved to the Trash. */
  removed: number;
  /** Raycast versions kept in the Trash because the file had other changes. */
  conflicts: number;
  noteCount: number;
  /** What could not be done, in words fit for a toast. */
  problems: string[];
}

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`;

/** What a run did, in a few words, e.g. "2 notes imported, 1 file written". Empty when it did nothing. */
export const describeReport = (report: FolderReport): string =>
  [
    report.imported > 0 ? `${plural(report.imported, "note")} imported` : "",
    report.updated > 0 ? `${plural(report.updated, "note")} updated` : "",
    report.written > 0 ? `${plural(report.written, "file")} written` : "",
    report.removed > 0 ? `${plural(report.removed, "file")} moved to the Trash` : "",
    report.conflicts > 0 ? `${plural(report.conflicts, "Raycast version")} kept in the Trash` : "",
  ]
    .filter((part) => part !== "")
    .join(", ");

const emptyReport = (): FolderReport => ({
  imported: 0,
  updated: 0,
  written: 0,
  removed: 0,
  conflicts: 0,
  noteCount: 0,
  problems: [],
});

export const isFolderAvailable = (folder: string): boolean => {
  try {
    return fs.statSync(folder).isDirectory();
  } catch {
    return false;
  }
};

const readIfExists = (filePath: string): string | undefined => {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
};

const reason = (error: unknown): string =>
  (error as NodeJS.ErrnoException)?.code ?? (error instanceof Error ? error.message : String(error));

// Text that is not UTF-8 cannot be read without changing it: decoded and encoded again, it
// comes back different
const readText = (filePath: string): string | undefined => {
  const bytes = fs.readFileSync(filePath);
  const text = bytes.toString("utf8");
  return Buffer.from(text, "utf8").equals(bytes) ? text : undefined;
};

interface Scan {
  files: FolderFile[];
  /** Files left unread because they are not UTF-8 text. */
  notText: string[];
}

// Lists the Markdown files in the folder, reading the ones `choose` asks for once it has seen
// the names. A file that cannot be read is still listed, so its name stays taken, but it is
// never touched. The same goes for anything else that has such a name (a folder, say), which
// no note is given. A file in another encoding counts as one that cannot be read, whether
// the folder is synced or a note is saved: brought into a note or rewritten, its text would
// not survive.
const scanFolder = (folder: string, choose: (names: string[]) => (name: string) => boolean): Scan => {
  const entries = fs.readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.name.endsWith(".md"));
  const wanted = choose(entries.map((entry) => entry.name));
  const files: FolderFile[] = [];
  const notText: string[] = [];
  for (const entry of entries) {
    const name = entry.name;
    if (entry.isDirectory()) {
      files.push({ name, notAFile: true });
      continue;
    }
    if (!wanted(name)) {
      files.push({ name });
      continue;
    }
    try {
      const filePath = path.join(folder, name);
      const stats = fs.statSync(filePath);
      if (!stats.isFile()) {
        files.push({ name, notAFile: true });
        continue;
      }
      const content = readText(filePath);
      if (content === undefined) {
        files.push({ name });
        notText.push(name);
        continue;
      }
      files.push({
        name,
        content,
        mtimeMs: stats.mtimeMs,
        birthtimeMs: stats.birthtimeMs > 0 ? stats.birthtimeMs : stats.mtimeMs,
      });
    } catch {
      files.push({ name });
    }
  }
  return { files, notText };
};

// Records are about one folder; pointed at another folder, the extension starts afresh
const stateFor = (state: SyncState, folder: string): SyncState =>
  state.folder === folder ? state : emptySyncState(folder);

const isSettled = (record: SyncRecord | undefined, note: Note): boolean =>
  record !== undefined && !record.pending && record.noteHash === noteHash(note);

interface RunOptions {
  mode: "sync" | "export";
  saved?: Map<string, Note | undefined>;
  deleted?: DeletedNote[];
  only?: Set<string>;
  claimByTitle?: boolean;
}

// A sync reads every file. A save reads only the files of the notes it is about, so it
// stays quick however many notes there are.
const filesToRead = (
  options: RunOptions,
  notes: Note[],
  state: SyncState,
  platform: NodeJS.Platform,
  names: string[],
): ((name: string) => boolean) => {
  if (options.mode === "sync") {
    return () => true;
  }
  const inScope = notes.filter((note) => !options.only || options.only.has(note.id));
  // Until every note has a record, which file is whose can only be told by reading them
  if (!options.only && inScope.some((note) => !state.records[note.id])) {
    return () => true;
  }
  // A file that is gone may have been given another name outside Raycast, which only reading
  // the others can tell. Written again under its old name, the renamed file would come back
  // as a second note.
  const present = new Set(names.map((name) => fileNameKey(name)));
  const isGone = (file: string | undefined): boolean => file !== undefined && !present.has(fileNameKey(file));
  if (inScope.some((note) => isGone(state.records[note.id]?.file))) {
    return () => true;
  }
  const exact = new Set<string>();
  const prefixes: string[] = [];
  const add = (name: string | undefined) => {
    if (name) {
      exact.add(fileNameKey(name));
    }
  };
  for (const note of inScope) {
    if (isSettled(state.records[note.id], note) && !options.saved?.has(note.id)) {
      continue;
    }
    add(state.records[note.id]?.file);
    add(slugFileName(note.title));
    const previous = options.saved?.get(note.id);
    if (previous) {
      add(slugFileName(previous.title));
    }
    // The note's own name and its numbered variants
    prefixes.push(fileNameKey(fileBaseName(note.title, platform)));
  }
  for (const removal of state.removals) {
    add(removal.file);
  }
  // Whether the file under the name of a note deleted before it had a record is that note's
  // is told by the title in the file
  for (const removed of options.deleted ?? []) {
    if (!removed.file) {
      add(slugFileName(removed.title));
    }
  }
  return (name) => {
    const key = fileNameKey(name);
    return exact.has(key) || prefixes.some((prefix) => key.startsWith(prefix));
  };
};

const stamp = (date: Date): string => {
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`
  );
};

const blankRecord = (file: string): SyncRecord => ({ file, fileHash: "", fileSem: "", noteHash: "" });

const sameRemoval = (a: PendingRemoval, b: PendingRemoval): boolean => a.file === b.file && a.fileHash === b.fileHash;

const addRemoval = (sync: SyncState, removal: PendingRemoval): void => {
  if (!sync.removals.some((known) => sameRemoval(known, removal))) {
    sync.removals.push(removal);
  }
};

interface Pass {
  report: FolderReport;
  blocked: SyncPlan["blocked"];
  /** Another command saved while this one was deciding, so nothing was done. */
  outdated: boolean;
  /** A file changed between being looked at and being written, so it was left for another look. */
  overtaken: boolean;
}

// One pass: look, decide, carry out. The decision is only acted on if the notes and the sync state
// are still what it was based on, and every file is checked again right before it is changed.
const runOnce = async (env: FolderEnv, options: RunOptions): Promise<Pass> => {
  const report = emptyReport();
  const platform = env.platform ?? process.platform;
  const now = (env.now ?? (() => new Date()))();
  if (!isFolderAvailable(env.folder)) {
    throw new FolderUnavailableError(env.folder);
  }
  const store = readStore(env.paths);
  if (store.status === "unreadable") {
    throw new StoreUnreadableError(store.reason ?? "it could not be read");
  }
  report.noteCount = store.notes.length;
  const state = stateFor(readSyncState(env.paths), env.folder);
  const plannedNotes = JSON.stringify(store.notes);
  const plannedState = JSON.stringify(state);
  const isCurrent = (notes: Note[], sync: SyncState): boolean =>
    JSON.stringify(notes) === plannedNotes && JSON.stringify(stateFor(sync, env.folder)) === plannedState;
  const outdated: Pass = { report, blocked: [], outdated: true, overtaken: false };

  const { files, notText } = scanFolder(env.folder, (names) =>
    filesToRead(options, store.notes, state, platform, names),
  );
  for (const name of notText) {
    report.problems.push(`"${name}" is not UTF-8 text, so it was left as it is`);
  }
  const plan = planSync({
    ...options,
    notes: store.notes,
    files,
    state,
    platform,
    now,
    newId: env.newId ?? newNoteId,
  });

  const moveToTrash = async (filePath: string): Promise<boolean> => {
    try {
      await env.trash([filePath]);
    } catch {
      // Judged by whether the file is still there
    }
    return !fs.existsSync(filePath);
  };

  // 1. Keep the Raycast version of every note a file is about to replace. If the Trash
  // does not work the copy stays in the extension's data folder; either way it exists
  // before anything is replaced, and without it the note is left as it is.
  const conflicts = plan.noteChanges.filter((change) => change.conflictCopy);
  if (conflicts.length > 0) {
    if (!isCurrent(readStore(env.paths).notes, readSyncState(env.paths))) {
      return outdated;
    }
    const dir = path.join(env.paths.dir, "conflicts");
    for (const change of conflicts) {
      const copy = change.conflictCopy as { title: string; content: string };
      const label = `Raycast version ${stamp(now)}`;
      let copyPath = path.join(dir, labelledFileName(copy.title, label, platform));
      try {
        fs.mkdirSync(dir, { recursive: true });
        for (let i = 2; fs.existsSync(copyPath); i++) {
          copyPath = path.join(dir, labelledFileName(copy.title, `${label} ${i}`, platform));
        }
        fs.writeFileSync(copyPath, copy.content, { flag: "wx" });
      } catch (error) {
        plan.noteChanges.splice(plan.noteChanges.indexOf(change), 1);
        // A write that depended on the change is dropped with it
        plan.writes = plan.writes.filter((write) => write.noteId !== change.id);
        report.problems.push(
          `"${copy.title}" was not updated from its file: its Raycast version could not be kept (${reason(error)})`,
        );
        continue;
      }
      if (!(await moveToTrash(copyPath))) {
        report.problems.push(
          `The Raycast version of "${copy.title}" could not be moved to the Trash; it is in the extension's data folder under "conflicts"`,
        );
      }
      report.conflicts++;
    }
  }

  // 2. Update the notes, and note down which files are about to be written or removed, so
  // that a run cut short here is finished by the next one instead of being misread
  const previousRecords = new Map<string, SyncRecord | undefined>();
  const writer = randomUUID();
  const isOwnMark = (record: SyncRecord | undefined): boolean => record?.pending === true && record.writer === writer;
  const committed = transact(env.paths, (draft) => {
    const sync = stateFor(draft.sync, env.folder);
    if (!isCurrent(draft.notes, sync)) {
      return false;
    }
    const byId = new Map(draft.notes.map((note) => [note.id, note]));

    for (const change of plan.noteChanges) {
      const note = byId.get(change.id);
      if (!note) {
        continue;
      }
      if (change.body !== undefined) {
        note.body = change.body;
      }
      if (change.tags !== undefined) {
        note.tags = change.tags;
      }
      note.updatedAt = change.updatedAt;
    }
    for (const note of plan.imports) {
      draft.notes.push(note);
      byId.set(note.id, note);
    }
    if (options.mode === "sync") {
      // Like the published sync: tags that came in with files show up in the tag pickers
      const known = new Set(draft.tags.map((tag) => tag.name));
      for (const tag of draft.notes.flatMap((note) => note.tags)) {
        if (!known.has(tag)) {
          known.add(tag);
          draft.tags.push({ name: tag, color: env.tagColor() });
        }
      }
    }

    for (const id of Object.keys(sync.records)) {
      if (!byId.has(id)) {
        delete sync.records[id];
      }
    }
    for (const { id, record } of [...plan.records, ...plan.noteChanges]) {
      if (byId.has(id)) {
        sync.records[id] = record;
      }
    }
    sync.removals = sync.removals.filter((removal) => !plan.settledRemovals.some((done) => sameRemoval(done, removal)));

    previousRecords.clear();
    for (const write of plan.writes) {
      const known = sync.records[write.noteId];
      previousRecords.set(write.noteId, known);
      // The record names the file that is being written. What was known about a file the
      // note is leaving does not carry over to the new one.
      const kept = known && known.file === write.file ? known : blankRecord(write.file);
      sync.records[write.noteId] = { ...kept, pending: true, writer };
      if (write.remove) {
        // Marked before the new file exists, so the old one can never be taken for a new note
        addRemoval(sync, { file: write.remove.file, fileHash: write.remove.hash, note: write.noteId });
      }
    }

    draft.sync = sync;
    report.noteCount = draft.notes.length;
    return true;
  });
  if (!committed) {
    return outdated;
  }
  report.updated = plan.noteChanges.length;
  report.imported = plan.imports.length;

  // What the last step has to record
  const written: PlannedWrite[] = [];
  const untouched: PlannedWrite[] = [];
  const settled: PendingRemoval[] = [];
  const leftBehind: PendingRemoval[] = [];
  let overtaken = false;

  // Moves files to the Trash, each only if it is still what it was when it was looked at
  const removeFiles = async (removals: PlannedRemoval[]): Promise<void> => {
    const ready: { file: string; filePath: string; fileHash: string }[] = [];
    for (const removal of removals) {
      const filePath = path.join(env.folder, removal.file);
      let content: string | undefined;
      try {
        content = readIfExists(filePath);
      } catch (error) {
        report.problems.push(`"${removal.file}" could not be moved to the Trash (${reason(error)})`);
        continue;
      }
      const fileHash = content === undefined ? undefined : hashText(content);
      if (fileHash === undefined || (removal.hash !== undefined && fileHash !== removal.hash)) {
        // Gone, or changed in the meantime and therefore an ordinary file again
        if (removal.hash !== undefined) {
          settled.push({ file: removal.file, fileHash: removal.hash });
        }
        continue;
      }
      ready.push({ file: removal.file, filePath, fileHash });
    }
    if (ready.length > 1) {
      try {
        await env.trash(ready.map((item) => item.filePath));
      } catch {
        // Whatever is still there is tried again one by one
      }
    }
    for (const item of ready) {
      let current: string | undefined;
      try {
        const content = readIfExists(item.filePath);
        current = content === undefined ? undefined : hashText(content);
      } catch {
        // Cannot be looked at, so it is not known to be the file that was to go
        current = "";
      }
      if (current !== undefined && current !== "" && current !== item.fileHash) {
        // Put there while the others were being moved: somebody's own file, and it stays
        settled.push({ file: item.file, fileHash: item.fileHash });
      } else if (current === undefined || (current === item.fileHash && (await moveToTrash(item.filePath)))) {
        report.removed++;
        settled.push({ file: item.file, fileHash: item.fileHash });
      } else {
        // Remembered, so that it is tried again and never comes back as a new note
        leftBehind.push({ file: item.file, fileHash: item.fileHash });
        report.problems.push(`"${item.file}" could not be moved to the Trash and was left in the folder`);
      }
    }
  };

  // 3. Write files
  for (const write of plan.writes) {
    const target = path.join(env.folder, write.file);
    let fd: number;
    let inPlace = false;
    try {
      const existing = readIfExists(target);
      const asExpected =
        write.expectHash === undefined
          ? existing === undefined
          : existing !== undefined && hashText(existing) === write.expectHash;
      if (!asExpected) {
        // Changed since it was looked at: it is decided again
        untouched.push(write);
        overtaken = true;
        continue;
      }
      if (write.keepOldInTrash) {
        if (!(await moveToTrash(target))) {
          untouched.push(write);
          report.problems.push(
            `"${write.file}" has changes that are not in Raycast and could not be moved to the Trash, so it was left as it is`,
          );
          continue;
        }
        report.removed++;
      }
      // An existing file is written in place, which keeps its creation date and Finder tags.
      // Neither way of opening it can bring back a file that was moved away just now, or
      // write over one that appeared just now.
      inPlace = existing !== undefined && !write.keepOldInTrash;
      fd = fs.openSync(target, inPlace ? "r+" : "wx");
    } catch (error) {
      untouched.push(write);
      if (inPlace && (error as NodeJS.ErrnoException).code === "ENOENT") {
        overtaken = true;
      } else {
        report.problems.push(`"${write.file}" could not be written (${reason(error)})`);
      }
      continue;
    }
    try {
      if (inPlace) {
        fs.ftruncateSync(fd, 0);
      }
      fs.writeFileSync(fd, write.content);
      written.push(write);
      report.written++;
    } catch (error) {
      // Stays marked as unfinished, so the next run writes it again rather than reading it
      report.problems.push(`"${write.file}" could not be written (${reason(error)})`);
      continue;
    } finally {
      fs.closeSync(fd);
    }
    if (write.remove) {
      await removeFiles([write.remove]);
    }
  }

  // 4. Move files to the Trash
  await removeFiles(plan.removals);

  // 5. Remember how things stand now
  if (written.length + untouched.length + settled.length + leftBehind.length > 0) {
    transact(env.paths, (draft) => {
      const sync = stateFor(draft.sync, env.folder);
      const ids = new Set(draft.notes.map((note) => note.id));
      // A record is only touched while it still carries this run's mark. If another command
      // has marked or settled it since, that command knows more about the file than this
      // run does, and putting back what this run remembers could make an old file look
      // like a new edit.
      for (const write of written) {
        if (ids.has(write.noteId) && isOwnMark(sync.records[write.noteId])) {
          sync.records[write.noteId] = write.record;
        }
      }
      for (const write of untouched) {
        // Nothing was written, so the file is as trustworthy as it was before this run. A
        // file that was to be removed stays marked: another command may have done the
        // write, and the next run settles it either way.
        if (isOwnMark(sync.records[write.noteId])) {
          const previous = previousRecords.get(write.noteId);
          if (previous) {
            sync.records[write.noteId] = previous;
          } else {
            delete sync.records[write.noteId];
          }
        }
      }
      sync.removals = sync.removals.filter((removal) => !settled.some((done) => sameRemoval(done, removal)));
      for (const removal of leftBehind) {
        addRemoval(sync, removal);
      }
      draft.sync = sync;
    });
  }

  return { report, blocked: plan.blocked, outdated: false, overtaken };
};

const merge = (total: FolderReport, pass: FolderReport): FolderReport => ({
  imported: total.imported + pass.imported,
  updated: total.updated + pass.updated,
  written: total.written + pass.written,
  removed: total.removed + pass.removed,
  conflicts: total.conflicts + pass.conflicts,
  noteCount: pass.noteCount,
  problems: [...new Set([...total.problems, ...pass.problems])],
});

const MAX_ATTEMPTS = 6;
const MAX_PASSES = 3;

const run = async (env: FolderEnv, options: RunOptions): Promise<FolderReport> => {
  let total = emptyReport();
  let passes = 0;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const pass = await runOnce(env, options);
    if (pass.outdated) {
      total.noteCount = pass.report.noteCount;
      continue;
    }
    total = merge(total, pass.report);
    passes++;
    // A note can be waiting for a name that another note gives up in the same run, and a
    // file that changed while this was deciding has to be looked at again
    const progressed = pass.report.written + pass.report.removed + pass.report.imported + pass.report.updated > 0;
    const again = pass.overtaken || (pass.blocked.length > 0 && progressed);
    if (!again || passes === MAX_PASSES) {
      for (const blocked of pass.blocked) {
        total.problems.push(`"${blocked.title}" could not be saved as "${blocked.file}": another file has that name`);
      }
      return total;
    }
  }
  if (passes === 0) {
    total.problems.push("Notes were being saved by another command the whole time, so nothing was done");
  }
  return total;
};

/**
 * Two-way sync. A change made in the folder is brought into Raycast, a change made in
 * Raycast is written to the folder, a new file becomes a note and a missing file is written
 * again. When both sides changed, the file wins and the Raycast version goes to the Trash.
 */
export const syncFolder = (env: FolderEnv): Promise<FolderReport> => run(env, { mode: "sync" });

/**
 * Writes what was just saved or deleted in Raycast to the folder. Only the files of those notes are looked at.
 *
 * @param changes.saved the notes that were saved, each with the version from before (undefined for a new note)
 * @param changes.deleted what `forgetNotes` returned for the notes that were deleted
 */
export const exportChanges = (
  env: FolderEnv,
  changes: { saved?: Map<string, Note | undefined>; deleted?: DeletedNote[] },
): Promise<FolderReport> =>
  run(env, { mode: "export", saved: changes.saved, deleted: changes.deleted, only: new Set(changes.saved?.keys()) });

/**
 * Writes every note that is not in the folder yet, or whose file is behind Raycast. Never
 * reads changes back: a file with edits of its own is left for a sync.
 */
export const exportPending = (env: FolderEnv): Promise<FolderReport> => run(env, { mode: "export" });

/**
 * Writes every note to a folder once, for the Export Notes command. A file that is already
 * what its note says is left alone; one that says something else goes to the Trash before
 * it is replaced; files that are not a note's are not touched. Nothing is remembered about
 * the folder afterwards, and what is remembered about the Auto Save folder stays as it is.
 */
export const exportOnce = async (env: FolderEnv): Promise<FolderReport> => {
  const scratch = path.join(os.tmpdir(), `quick-notes-export-${randomUUID()}.json`);
  try {
    const once: FolderEnv = { ...env, paths: { ...env.paths, sync: scratch } };
    const notes = readStore(env.paths).notes;
    // Each note counts as saved just now, which is what makes it win over a file that differs
    const saved = new Map<string, Note | undefined>(notes.map((note) => [note.id, note]));
    return await run(once, { mode: "export", saved, only: new Set(saved.keys()), claimByTitle: false });
  } finally {
    fs.rmSync(scratch, { force: true });
  }
};

/**
 * For the transaction that deletes notes: marks their files for removal in the same save,
 * so a file can never come back as a new note, even if the folder cannot be reached right
 * now. Hand the result to `exportChanges` to move the files to the Trash.
 */
export const forgetNotes = (draft: Draft, folder: string | undefined, notes: Note[]): DeletedNote[] => {
  const tracked = folder !== undefined && draft.sync.folder === folder;
  return notes.map((note) => {
    const record = tracked ? draft.sync.records[note.id] : undefined;
    if (!record) {
      return { title: note.title };
    }
    delete draft.sync.records[note.id];
    // A file whose write may have been cut short is only known by what it held before and
    // by what was being written to it
    const hashes = record.pending ? [record.fileHash, hashText(serializeNoteToMarkdown(note))] : [record.fileHash];
    for (const fileHash of hashes) {
      if (fileHash !== "") {
        addRemoval(draft.sync, { file: record.file, fileHash });
      }
    }
    return { title: note.title, file: record.file };
  });
};

export const findNoteFile = (
  paths: StorePaths,
  folder: string,
  note: Note,
  platform: NodeJS.Platform = process.platform,
): string | undefined => {
  let names: string[];
  try {
    names = fs.readdirSync(folder).filter((name) => name.endsWith(".md"));
  } catch {
    return undefined;
  }
  const caseSensitive = isCaseSensitiveListing(names);
  const byKey = new Map(names.map((name) => [fileNameKey(name, caseSensitive), name]));
  const existing = (name: string | undefined) =>
    name === undefined ? undefined : byKey.get(fileNameKey(name, caseSensitive));

  const state = stateFor(readSyncState(paths), folder);
  const recorded = existing(state.records[note.id]?.file);
  if (recorded) {
    return path.join(folder, recorded);
  }
  // Not synced yet: the name it would be given, then the name the published version used
  const targets = allocateFileNames(
    readStore(paths).notes.map((other) => ({
      id: other.id,
      title: other.title,
      createdAt: other.createdAt,
      recordedFile: state.records[other.id]?.file,
    })),
    names.map((name) => ({ name })),
    platform,
    caseSensitive,
  );
  const name = existing(targets.get(note.id)) ?? existing(slugFileName(note.title));
  return name ? path.join(folder, name) : undefined;
};
