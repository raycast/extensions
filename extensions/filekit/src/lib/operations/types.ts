import type { Fingerprint } from "../filesystem/stat";

/** Operations that produced a new item. Undo moves it to the Trash if it is unchanged. */
export const PRODUCING_TYPES = [
  "create-file",
  "create-folder",
  "copy",
  "duplicate",
  "compress",
  "extract",
  "convert",
  "scaffold",
  "process",
] as const;
/** Operations that relocated an existing item. Undo moves it back if it is unchanged and the old spot is free. */
export const RELOCATING_TYPES = ["move", "rename", "organize"] as const;

/** Operations that changed a file's contents in place. Undo restores the backed-up original. */
/** Edits in place. "sync" mixes copies (trashed on undo), replacements (restored) and removals (moved back). */
export const EDITING_TYPES = ["edit", "metadata", "sync"] as const;

export type ProducingType = (typeof PRODUCING_TYPES)[number];
export type EditingType = (typeof EDITING_TYPES)[number];
export type RelocatingType = (typeof RELOCATING_TYPES)[number];
export type OperationType = ProducingType | RelocatingType | EditingType;
export type OperationStatus = "pending" | "completed" | "partial" | "failed" | "undone";

export function isRelocating(type: OperationType): type is RelocatingType {
  return (RELOCATING_TYPES as readonly string[]).includes(type);
}

export interface PreviousMetadata {
  tags?: string[];
  modifiedMs?: number;
  createdMs?: number;
  comment?: string;
  /** Permission bits (since v2.4). */
  mode?: number;
}

export interface OperationItem {
  /** Where the item is now. */
  path: string;
  fingerprint: Fingerprint;
  /** For move/rename: where it came from. */
  originalPath?: string;
  /** For a replace: the path whose previous item went to the Trash. */
  replacedPath?: string;
  /** For an in-place edit: where the original contents were kept. */
  backupPath?: string;
  /** For a metadata change: the values before it, restored by Undo. */
  previous?: PreviousMetadata;
}

export interface FileOperation {
  id: string;
  type: OperationType;
  /** Short human label, such as "Created notes.md". Never contains file contents. */
  label: string;
  timestamp: number;
  status: OperationStatus;
  items: OperationItem[];
  undoable: boolean;
  /** Folders this operation created (deepest last). Undo removes them again if they are empty. */
  createdFolders?: string[];
}
