// Decides what a folder sync or a save should do. Pure: it is given the notes, the files
// and what they looked like when they last agreed, and returns the steps to take.
import { allocateFileNames, fileBaseName, fileNameKey, isCaseSensitiveListing, slugFileName } from "./filenames";
import type { NameRequest } from "./filenames";
import { parseMarkdownNote, renderNoteFile, serializeNoteToMarkdown } from "./frontmatter";
import type { ParsedMarkdownNote } from "./frontmatter";
import { hashText } from "./ids";
import { getH1Title, makeUniqueTitle } from "./titles";
import type { Note, PendingRemoval, SyncRecord, SyncState } from "./types";

export interface FolderFile {
  name: string;
  /** Left out when the file was not read. Such a file is never changed, removed or imported. */
  content?: string;
  /** Something else that has a Markdown file's name, a folder for example. No note is given that name. */
  notAFile?: boolean;
  mtimeMs?: number;
  birthtimeMs?: number;
}

/** A note that was deleted in Raycast, whose file is to follow it into the Trash. */
export interface DeletedNote {
  title: string;
  /** The file the note was last synced with, when that is known. */
  file?: string;
}

export interface PlanInput {
  /** "sync" reconciles both ways. "export" only writes to the folder: a file changed there waits for a sync. */
  mode: "sync" | "export";
  notes: Note[];
  /** Every Markdown file in the folder. */
  files: FolderFile[];
  state: SyncState;
  /** Notes the user saved in Raycast just now, with the version from before (undefined: newly created). */
  saved?: Map<string, Note | undefined>;
  deleted?: DeletedNote[];
  /** Decide only for these notes; the others are still taken into account for names. */
  only?: Set<string>;
  /** False for a one-off export, where a file under another name is never a note's own. */
  claimByTitle?: boolean;
  platform: NodeJS.Platform;
  now: Date;
  newId: () => string;
}

export interface PlannedWrite {
  noteId: string;
  file: string;
  content: string;
  /** Hash the file at `file` must have right before it is written. Undefined: no file may be there. */
  expectHash?: string;
  /** The file at `file` holds changes Raycast does not have: it goes to the Trash instead of being overwritten. */
  keepOldInTrash?: boolean;
  /** The note's previous file, moved to the Trash once the new one is written. */
  remove?: { file: string; hash: string };
  /** What to remember once written. `noteHash` is the version of the note that was rendered. */
  record: SyncRecord;
}

export interface PlannedRemoval {
  file: string;
  /** Hash the file must still have. Undefined: remove it whatever it holds. */
  hash?: string;
}

export interface NoteChange {
  id: string;
  /** Hash of the note the change was planned against. */
  baseHash: string;
  body?: string;
  tags?: string[];
  updatedAt: string;
  /** Raycast and the file both changed: the Raycast version is kept in the Trash before it is replaced. */
  conflictCopy?: { title: string; content: string };
  record: SyncRecord;
}

export interface SyncPlan {
  /** Notes to update from their files. */
  noteChanges: NoteChange[];
  /** Notes to create from files that belong to no note. */
  imports: Note[];
  /** Records that can be stored without touching the folder. */
  records: { id: string; record: SyncRecord }[];
  writes: PlannedWrite[];
  removals: PlannedRemoval[];
  /** Pending removals that no longer apply: the file is gone or has been changed since. */
  settledRemovals: PendingRemoval[];
  /** Notes that cannot be written yet because another file has their name. */
  blocked: { noteId: string; title: string; file: string }[];
}

/** Fingerprint of the parts of a note that are written to its file. */
export const noteHash = (note: Pick<Note, "title" | "body" | "tags" | "icon">): string =>
  hashText(JSON.stringify([note.title, note.body, note.tags, note.icon ?? null]));

const unifyLineEndings = (text: string): string => text.replace(/\r\n/g, "\n");

// Like the published sync, tags are only taken from a file that states them
const fileTags = (parsed: ParsedMarkdownNote): string[] | undefined =>
  parsed.hasFrontmatter && parsed.tags ? parsed.tags : undefined;

/** Fingerprint of what a sync reads from a file, so reformatting a file is not an edit. */
export const fileMeaning = (parsed: ParsedMarkdownNote): string =>
  hashText(JSON.stringify([unifyLineEndings(parsed.body), fileTags(parsed) ?? null]));

// The text of a file as it belongs in a note with this title. The parser takes the generated
// heading out only when the frontmatter carries the same title; when the title in the file
// was edited or removed, the heading Quick Notes wrote for the note is still not body text.
const bodyFor = (parsed: ParsedMarkdownNote, title: string): string => {
  if (parsed.title === title) {
    return parsed.body;
  }
  const lines = parsed.body.split("\n");
  return lines[0]?.trimEnd() === `# ${title}`
    ? lines
        .slice(1)
        .join("\n")
        .replace(/^\s*\n/, "")
    : parsed.body;
};

const sameList = (a: string[], b: string[]): boolean => a.length === b.length && a.every((item, i) => item === b[i]);

const sameRecord = (a: SyncRecord | undefined, b: SyncRecord): boolean =>
  a !== undefined &&
  !a.pending &&
  a.file === b.file &&
  a.fileHash === b.fileHash &&
  a.fileSem === b.fileSem &&
  a.noteHash === b.noteHash;

interface FileView extends FolderFile {
  hash: string;
  parsed: ParsedMarkdownNote;
  /** Matched to a note or otherwise spoken for. */
  used: boolean;
}

export const planSync = (input: PlanInput): SyncPlan => {
  const { mode, notes, state, platform, now } = input;
  const saved = input.saved ?? new Map<string, Note | undefined>();
  const plan: SyncPlan = {
    noteChanges: [],
    imports: [],
    records: [],
    writes: [],
    removals: [],
    settledRemovals: [],
    blocked: [],
  };

  const caseSensitive = isCaseSensitiveListing(input.files.map((file) => file.name));
  const key = (name: string) => fileNameKey(name, caseSensitive);
  const files = new Map<string, FileView>();
  for (const file of [...input.files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const parsed = parseMarkdownNote(file.content ?? "");
    files.set(key(file.name), { ...file, hash: hashText(file.content ?? ""), parsed, used: file.notAFile === true });
  }
  const wasRead = (file: FileView) => file.content !== undefined;

  // What a sync would read back from the note's own file
  const ownFiles = new Map<Note, ParsedMarkdownNote>();
  const ownFile = (note: Note): ParsedMarkdownNote => {
    let own = ownFiles.get(note);
    if (!own) {
      own = parseMarkdownNote(serializeNoteToMarkdown(note));
      ownFiles.set(note, own);
    }
    return own;
  };
  const sameBody = (parsed: ParsedMarkdownNote, note: Note): boolean =>
    unifyLineEndings(bodyFor(parsed, note.title)) === unifyLineEndings(ownFile(note).body);
  const sameTags = (parsed: ParsedMarkdownNote, note: Note): boolean => {
    const tags = fileTags(parsed);
    return tags === undefined || sameList(tags, ownFile(note).tags ?? []);
  };
  // The file says what the note says, however either of them is formatted
  const agrees = (parsed: ParsedMarkdownNote, note: Note): boolean => sameBody(parsed, note) && sameTags(parsed, note);

  // Files that are to go to the Trash are never imported. The file of a deleted note is
  // removed now; the file a note has outgrown waits until it is known whether the note
  // really has another one.
  const noteIds = new Set(notes.map((note) => note.id));
  const previousFiles: { noteId: string; file: FileView }[] = [];
  for (const removal of state.removals) {
    const file = files.get(key(removal.file));
    if (!file || (wasRead(file) && file.hash !== removal.fileHash)) {
      plan.settledRemovals.push(removal);
      continue;
    }
    file.used = true;
    if (!wasRead(file)) {
      continue;
    }
    if (removal.note !== undefined && noteIds.has(removal.note)) {
      previousFiles.push({ noteId: removal.note, file });
    } else {
      plan.removals.push({ file: file.name, hash: file.hash });
    }
  }

  // Which file is which note's: the one it was last synced with, then the one at its name,
  // then one that carries its title
  const matched = new Map<string, FileView>();
  const claim = (note: Note, file: FileView | undefined) => {
    if (file && !file.used && !matched.has(note.id)) {
      file.used = true;
      matched.set(note.id, file);
    }
  };
  for (const note of notes) {
    const record = state.records[note.id];
    if (record) {
      claim(note, files.get(key(record.file)));
    }
  }

  // Until a note has a record, its file is the one the published version wrote under its
  // title, and that version wrote notes whose titles make the same file name ("Résumé" and
  // "Resume") to one file. The title in the file tells whose it is, so the file of a note
  // that was deleted or renamed just now goes with that note, and is not taken for the file
  // of the note that would be given the name next.
  const carries = (file: FileView | undefined, title: string): file is FileView =>
    file !== undefined && !file.used && wasRead(file) && file.parsed.title === title;
  const removedWithFile = new Set<DeletedNote>();
  for (const removed of input.deleted ?? []) {
    const file = removed.file ? undefined : files.get(key(slugFileName(removed.title)));
    if (carries(file, removed.title)) {
      file.used = true;
      plan.removals.push({ file: file.name, hash: file.hash });
      removedWithFile.add(removed);
    }
  }
  const underOldTitle = new Map<string, string>();
  for (const note of notes) {
    const previous = saved.get(note.id);
    if (previous && previous.title !== note.title && !state.records[note.id]) {
      const file = files.get(key(slugFileName(previous.title)));
      if (carries(file, previous.title)) {
        claim(note, file);
        underOldTitle.set(note.id, file.name);
      }
    }
  }

  const requests: NameRequest[] = notes.map((note) => {
    const recorded = state.records[note.id]?.file ?? underOldTitle.get(note.id);
    // A recorded file that something else has by now is no longer this note's
    const lost = recorded !== undefined && !matched.has(note.id) && files.has(key(recorded));
    return {
      id: note.id,
      title: note.title,
      createdAt: note.createdAt,
      recordedFile: lost ? undefined : recorded,
      isNew: saved.has(note.id) && saved.get(note.id) === undefined,
    };
  });
  // A file without a title that says what a note created just now says, under that note's own
  // name, is the file the note was made from (Import Notes on a file in the folder). It is the
  // note's to have: left where it is under a name of its own, it would come back as a second note.
  const madeFrom = (file: FileView): string | undefined =>
    notes.find(
      (note) =>
        saved.has(note.id) &&
        saved.get(note.id) === undefined &&
        key(`${fileBaseName(note.title, platform)}.md`) === key(file.name) &&
        agrees(file.parsed, note),
    )?.title;
  // A file that is already spoken for is not a name another note can be given
  const existingFiles = () =>
    [...files.values()].map((file) => ({
      name: file.name,
      title: wasRead(file) ? (file.parsed.title ?? madeFrom(file)) : undefined,
      reserved: file.used,
    }));
  const targets = allocateFileNames(requests, existingFiles(), platform, caseSensitive);
  const targetOf = (note: Note) => targets.get(note.id) as string;

  for (const note of notes) {
    claim(note, files.get(key(targetOf(note))));
  }
  const targetKeys = new Set([...targets.values()].map(key));
  for (const note of notes) {
    // Renamed in Raycast just now, before any record exists: its file is under the old title
    const previous = saved.get(note.id);
    if (previous && !state.records[note.id]) {
      const file = files.get(key(slugFileName(previous.title)));
      if (file && !targetKeys.has(key(file.name))) {
        claim(note, file);
      }
    }
  }
  for (const file of input.claimByTitle === false ? [] : files.values()) {
    const title = file.parsed.title;
    if (!file.used && wasRead(file) && title !== undefined) {
      const note = notes.find((candidate) => candidate.title === title && !matched.has(candidate.id));
      if (note) {
        claim(note, file);
      }
    }
  }

  // A move to another name that did not finish: if the note has its new file, the old one
  // can go; if not, the old one is still the note's file and the move is done again
  const outgrown = new Set<FileView>();
  for (const { noteId, file } of previousFiles) {
    if (matched.has(noteId)) {
      plan.removals.push({ file: file.name, hash: file.hash });
    } else {
      matched.set(noteId, file);
      outgrown.add(file);
    }
  }

  // The file of a note deleted in Raycast goes to the Trash, unless another note has it
  for (const removed of input.deleted ?? []) {
    if (removedWithFile.has(removed)) {
      continue;
    }
    const names = removed.file
      ? [removed.file]
      : [slugFileName(removed.title), `${fileBaseName(removed.title, platform)}.md`];
    const file = names.map((name) => files.get(key(name))).find((candidate) => candidate && !candidate.used);
    if (file) {
      file.used = true;
      plan.removals.push({ file: file.name });
    }
  }

  const remember = (id: string, record: SyncRecord) => {
    if (!sameRecord(state.records[id], record)) {
      plan.records.push({ id, record });
    }
  };

  // The published sync rewrote every file so that each one has the frontmatter header. That
  // promise is kept for files that have none; a file that has one is left as it is.
  const lacksHeader = (file: FileView): boolean => mode === "sync" && !file.parsed.hasFrontmatter;

  // Plans writing the note to its file; `current` is the file it has now, if any
  const planWrite = (note: Note, current: FileView | undefined, keepOldInTrash = false) => {
    const target = targetOf(note);
    const inPlace = current !== undefined && key(current.name) === key(target);
    const file = inPlace ? current.name : target;
    if (!inPlace && files.has(key(target))) {
      plan.blocked.push({ noteId: note.id, title: note.title, file: target });
      return;
    }
    const content = renderNoteFile(note, current?.content);
    const record: SyncRecord = {
      file,
      fileHash: hashText(content),
      fileSem: fileMeaning(parseMarkdownNote(content)),
      noteHash: noteHash(note),
    };
    if (inPlace && content === current.content) {
      remember(note.id, record);
      return;
    }
    plan.writes.push({
      noteId: note.id,
      file,
      content,
      expectHash: inPlace ? current.hash : undefined,
      keepOldInTrash: inPlace && keepOldInTrash ? true : undefined,
      remove: !inPlace && current ? { file: current.name, hash: current.hash } : undefined,
      record,
    });
  };

  const planPull = (note: Note, file: FileView, conflict: boolean, stale: boolean) => {
    const tags = fileTags(file.parsed);
    // Only what the file says differently is taken, so an edit to the tags does not
    // reformat the body and the other way round
    const changes: { body?: string; tags?: string[] } = {};
    const body = bodyFor(file.parsed, note.title);
    if (!sameBody(file.parsed, note)) {
      changes.body = body;
    }
    if (tags && !sameTags(file.parsed, note)) {
      changes.tags = tags;
    }
    const updated: Note = { ...note, ...changes };
    const record: SyncRecord = {
      file: file.name,
      fileHash: file.hash,
      fileSem: fileMeaning(file.parsed),
      noteHash: noteHash(updated),
    };
    if (changes.body === undefined && changes.tags === undefined) {
      remember(note.id, record);
    } else {
      // An emptied file may be an interrupted write rather than an edit, so keep the text
      const losesText = body.trim() === "" && note.body.trim() !== "";
      plan.noteChanges.push({
        id: note.id,
        baseHash: noteHash(note),
        ...changes,
        updatedAt: new Date(Math.min(file.mtimeMs ?? now.getTime(), now.getTime())).toISOString(),
        conflictCopy: conflict || losesText ? { title: note.title, content: serializeNoteToMarkdown(note) } : undefined,
        record,
      });
    }
    if (stale || lacksHeader(file)) {
      // Like the published sync, the file is then written under the note's own name
      planWrite(updated, file);
    }
  };

  // A file at a shared name that holds exactly what another note with that name would write
  // is that note's copy, not an edit: two titles used to end up in one file
  const isCopyOfAnotherNote = (file: FileView, note: Note): boolean =>
    notes.some(
      (other) =>
        other !== note &&
        key(slugFileName(other.title)) === key(file.name) &&
        (file.parsed.title === undefined || file.parsed.title === other.title) &&
        agrees(file.parsed, other),
    );

  for (const note of notes) {
    if (input.only && !input.only.has(note.id)) {
      continue;
    }
    const file = matched.get(note.id);
    if (!file) {
      // No file yet, or it was deleted: a missing file never deletes a note
      planWrite(note, undefined);
      continue;
    }
    if (!wasRead(file)) {
      continue;
    }
    if (outgrown.has(file)) {
      // Unchanged since the move was decided, so there is nothing in it to bring in
      planWrite(note, file);
      continue;
    }
    const known = state.records[note.id];
    // A write that was cut short was to the file its record names. About any other file
    // that record says nothing, so that file is judged by what it holds.
    const record = known?.pending && key(known.file) !== key(file.name) ? undefined : known;
    const previous = saved.get(note.id);
    const current = noteHash(note);
    const meaning = fileMeaning(file.parsed);
    const stale = key(file.name) !== key(targetOf(note));

    let fileChanged: boolean;
    let noteChanged: boolean;
    if (record?.pending) {
      // A write to this file was cut short, so what it holds cannot be taken for an edit
      if (agrees(file.parsed, note)) {
        fileChanged = false;
        noteChanged = false;
      } else if (file.hash === record.fileHash || (previous && agrees(file.parsed, previous))) {
        // The write never started, or it finished before the note was saved again: the
        // file holds a version Raycast wrote
        fileChanged = false;
        noteChanged = true;
      } else {
        planWrite(note, file, true);
        continue;
      }
    } else if (record) {
      fileChanged = file.hash !== record.fileHash && meaning !== record.fileSem;
      noteChanged = current !== record.noteHash;
      if (fileChanged && noteChanged && agrees(file.parsed, note)) {
        // Both were changed to the same thing
        fileChanged = false;
        noteChanged = false;
      }
    } else if (agrees(file.parsed, note)) {
      fileChanged = false;
      noteChanged = false;
    } else if ((previous && agrees(file.parsed, previous)) || isCopyOfAnotherNote(file, note)) {
      // The file is what Raycast wrote before the note changed
      fileChanged = false;
      noteChanged = true;
    } else {
      fileChanged = true;
      noteChanged = true;
    }

    if (!fileChanged && !noteChanged) {
      if (stale || lacksHeader(file)) {
        planWrite(note, file);
      } else {
        remember(note.id, { file: file.name, fileHash: file.hash, fileSem: meaning, noteHash: current });
      }
    } else if (!fileChanged) {
      planWrite(note, file);
    } else if (noteChanged && saved.has(note.id)) {
      // Saved in Raycast just now while the file holds other changes: the note wins and
      // the file is kept in the Trash
      planWrite(note, file, true);
    } else if (mode === "sync") {
      // A file other than the one the note was last in step with may be another text
      // altogether (a copy that kept the title), so what the note says is kept as well
      const anotherFile = record !== undefined && key(record.file) !== key(file.name);
      planPull(note, file, noteChanged || anotherFile, stale);
    }
  }

  if (mode === "sync") {
    const takenTitles = new Set(notes.map((note) => note.title));
    const imported: { note: Note; file: FileView }[] = [];
    for (const file of files.values()) {
      if (file.used || !wasRead(file)) {
        continue;
      }
      file.used = true;
      let title = file.parsed.title ?? file.name.slice(0, -".md".length);
      if (title.trim() === "") {
        title = getH1Title(file.parsed.body) ?? "Untitled note";
      }
      title = makeUniqueTitle(title, takenTitles);
      takenTitles.add(title);
      const createdAt = file.parsed.createdAt ?? (file.birthtimeMs !== undefined ? new Date(file.birthtimeMs) : now);
      imported.push({
        file,
        note: {
          id: input.newId(),
          title,
          ...(file.parsed.icon ? { icon: file.parsed.icon } : {}),
          body: bodyFor(file.parsed, title),
          tags: file.parsed.tags ?? [],
          is_draft: false,
          createdAt: (isNaN(createdAt.getTime()) ? now : createdAt).toISOString(),
          updatedAt: new Date(file.mtimeMs ?? now.getTime()).toISOString(),
        },
      });
    }

    const importTargets = allocateFileNames(
      imported.map(({ note, file }) => ({
        id: note.id,
        title: note.title,
        createdAt: note.createdAt,
        recordedFile: file.name,
      })),
      existingFiles(),
      platform,
      caseSensitive,
      targets.values(),
    );
    for (const { note, file } of imported) {
      targets.set(note.id, importTargets.get(note.id) as string);
      plan.imports.push(note);
      if (key(file.name) === key(targetOf(note)) && !lacksHeader(file)) {
        // The file stays exactly as it was found
        remember(note.id, {
          file: file.name,
          fileHash: file.hash,
          fileSem: fileMeaning(file.parsed),
          noteHash: noteHash(note),
        });
      } else {
        planWrite(note, file);
      }
    }
  }

  return plan;
};
