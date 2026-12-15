/** A note as stored in quick-notes.json. Dates are ISO 8601 strings. */
export interface Note {
  /** Never changes once assigned; everything that edits or deletes a note finds it by this. */
  id: string;
  title: string;
  icon?: string;
  body: string;
  tags: string[];
  is_draft: boolean;
  pinned?: boolean;
  summary?: string;
  createdAt: string;
  updatedAt: string;
}

/** A tag as stored in tags.json. `color` is one of the names in `colors`. */
export interface Tag {
  name: string;
  color: string;
}

/**
 * What a note and its Markdown file looked like when they last agreed. Comparing each side
 * against this tells which one changed since, instead of guessing from the contents.
 */
export interface SyncRecord {
  /** File name inside the synced folder. */
  file: string;
  /** Hash of the file's bytes. */
  fileHash: string;
  /** Hash of what the file says once parsed (body, tags), so reformatting is not an edit. */
  fileSem: string;
  /** Hash of the note's title, body, tags and icon. */
  noteHash: string;
  /** Set while the note is being written to the file; a file left in this state is not trusted as an edit. */
  pending?: boolean;
  /** Which run set `pending`. A run only ever settles or takes back a mark that is still its own. */
  writer?: string;
}

/**
 * A file that is to go to the Trash: the file of a deleted note, or the file a note had
 * before it moved to another name. It is never imported while it is unchanged.
 */
export interface PendingRemoval {
  file: string;
  fileHash: string;
  /** The note this was the previous file of. It is only removed once that note has another file. */
  note?: string;
}

/** Contents of sync-state.json. Safe to delete: without it, sync falls back to comparing contents. */
export interface SyncState {
  version: 1;
  /** The folder the records are about; they are dropped when the preference points elsewhere. */
  folder: string;
  records: Record<string, SyncRecord>;
  removals: PendingRemoval[];
}
