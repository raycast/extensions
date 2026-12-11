// Makes a change to the notes and works out what it means for the Markdown folder, so that
// every command (the views and the AI tools alike) keeps the folder in step the same way.
import { newNoteId } from "../lib/ids";
import { noteHash } from "../lib/sync-plan";
import type { Note } from "../lib/types";
import { exportChanges, forgetNotes } from "./folder";
import type { DeletedNote, FolderEnv, FolderReport } from "./folder";
import { transact } from "./store";
import type { Draft, StorePaths, TransactOptions } from "./store";

export interface Workspace {
  paths: StorePaths;
  /** Set when notes are also saved to a folder as Markdown files. */
  folder?: FolderEnv;
}

export interface Committed<T> {
  result: T;
  /** Notes whose file is out of date now, each with the version from before (undefined for a new note). */
  saved: Map<string, Note | undefined>;
  /** Notes that were deleted, with what is known about their files. */
  deleted: DeletedNote[];
}

/**
 * Applies `change` to the stored notes and tags in one transaction. Whatever it adds, edits
 * or removes is found by comparing before and after, so a change cannot forget to tell the
 * folder about a note. Like any transaction, `change` may run more than once.
 */
export const commit = <T>(
  workspace: Workspace,
  change: (draft: Draft) => T,
  options: TransactOptions = {},
): Committed<T> =>
  transact(
    workspace.paths,
    (draft) => {
      const before = new Map(draft.notes.map((note) => [note.id, JSON.stringify(note)]));
      const result = change(draft);
      for (const note of draft.notes) {
        if (typeof note.id !== "string" || note.id === "") {
          note.id = newNoteId();
        }
      }

      const saved = new Map<string, Note | undefined>();
      const kept = new Set<string>();
      for (const note of draft.notes) {
        kept.add(note.id);
        const stored = before.get(note.id);
        if (stored === undefined) {
          saved.set(note.id, undefined);
        } else if (stored !== JSON.stringify(note)) {
          const previous = JSON.parse(stored) as Note;
          // Only what is written to the file counts: a new summary or a pin changes no file
          if (noteHash(previous) !== noteHash(note)) {
            saved.set(note.id, previous);
          }
        }
      }
      const gone = [...before].filter(([id]) => !kept.has(id)).map(([, stored]) => JSON.parse(stored) as Note);
      const deleted = forgetNotes(draft, workspace.folder?.folder, gone);
      return { result, saved, deleted };
    },
    options,
  );

export const affectsFolder = (committed: Pick<Committed<unknown>, "saved" | "deleted">): boolean =>
  committed.saved.size > 0 || committed.deleted.length > 0;

/**
 * Writes the files of the notes a change touched and moves the files of deleted notes to
 * the Trash. Resolves to undefined when there is no folder or nothing to do; rejects with
 * `FolderUnavailableError` when the folder cannot be reached (the change itself is saved,
 * and the folder catches up on the next save or sync).
 */
export const exportCommitted = async (
  workspace: Workspace,
  committed: Pick<Committed<unknown>, "saved" | "deleted">,
): Promise<FolderReport | undefined> => {
  if (!workspace.folder || !affectsFolder(committed)) {
    return undefined;
  }
  return exportChanges(workspace.folder, { saved: committed.saved, deleted: committed.deleted });
};
