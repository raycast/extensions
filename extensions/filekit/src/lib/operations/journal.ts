import { randomUUID } from "node:crypto";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";
import {
  type FileOperation,
  type OperationItem,
  type OperationStatus,
  type OperationType,
  PRODUCING_TYPES,
  EDITING_TYPES,
  RELOCATING_TYPES,
} from "./types";

const OPERATION_TYPES: ReadonlySet<string> = new Set<string>([
  ...PRODUCING_TYPES,
  ...RELOCATING_TYPES,
  ...EDITING_TYPES,
]);
const STATUSES: ReadonlySet<string> = new Set<OperationStatus>(["pending", "completed", "partial", "failed", "undone"]);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validatePrevious(p: Record<string, unknown>) {
  return {
    ...(Array.isArray(p.tags) ? { tags: p.tags.filter((t): t is string => typeof t === "string").slice(0, 100) } : {}),
    ...(isFiniteNumber(p.modifiedMs) ? { modifiedMs: p.modifiedMs } : {}),
    ...(isFiniteNumber(p.createdMs) ? { createdMs: p.createdMs } : {}),
    ...(typeof p.comment === "string" ? { comment: p.comment.slice(0, 1000) } : {}),
    ...(isFiniteNumber(p.mode) && p.mode >= 0 && p.mode <= 0o7777 ? { mode: p.mode } : {}),
  };
}

function validateItem(value: unknown): OperationItem | undefined {
  if (!isRecord(value) || typeof value.path !== "string" || !isRecord(value.fingerprint)) {
    return undefined;
  }
  const f = value.fingerprint;
  if (![f.size, f.mtimeMs, f.ino, f.dev].every(isFiniteNumber) || typeof f.isDirectory !== "boolean") {
    return undefined;
  }
  if (
    (f.sha256 !== undefined && typeof f.sha256 !== "string") ||
    (f.tree !== undefined && typeof f.tree !== "string") ||
    (f.treeSkipped !== undefined && typeof f.treeSkipped !== "boolean")
  ) {
    return undefined;
  }
  return {
    path: value.path,
    fingerprint: {
      size: f.size as number,
      mtimeMs: f.mtimeMs as number,
      ino: f.ino as number,
      dev: f.dev as number,
      isDirectory: f.isDirectory,
      ...(typeof f.sha256 === "string" ? { sha256: f.sha256 } : {}),
      ...(typeof f.tree === "string" ? { tree: f.tree } : {}),
      ...(f.treeSkipped === true ? { treeSkipped: true } : {}),
    },
    ...(typeof value.originalPath === "string" ? { originalPath: value.originalPath } : {}),
    ...(typeof value.replacedPath === "string" ? { replacedPath: value.replacedPath } : {}),
    ...(typeof value.backupPath === "string" ? { backupPath: value.backupPath } : {}),
    ...(isRecord(value.previous) ? { previous: validatePrevious(value.previous) } : {}),
  };
}

function validateOperation(value: unknown): FileOperation | undefined {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.type !== "string" ||
    !OPERATION_TYPES.has(value.type) ||
    typeof value.label !== "string" ||
    !isFiniteNumber(value.timestamp) ||
    typeof value.status !== "string" ||
    !STATUSES.has(value.status) ||
    typeof value.undoable !== "boolean" ||
    !Array.isArray(value.items)
  ) {
    return undefined;
  }
  const items = value.items.map(validateItem);
  if (items.some((item) => item === undefined)) {
    return undefined;
  }
  return {
    id: value.id,
    type: value.type as OperationType,
    label: value.label,
    timestamp: value.timestamp,
    status: value.status as OperationStatus,
    items: items as OperationItem[],
    undoable: value.undoable,
    ...(Array.isArray(value.createdFolders)
      ? {
          createdFolders: value.createdFolders
            .filter((f): f is string => typeof f === "string" && f.startsWith("/"))
            .slice(0, 1000),
        }
      : {}),
  };
}

export const journalSpec: VersionedSpec<FileOperation[]> = {
  key: "operation-journal",
  version: 1,
  fallback: () => [],
  validate: (data) => {
    if (!Array.isArray(data)) {
      return undefined;
    }
    // Drop individual bad entries instead of losing the whole history.
    return data.map(validateOperation).filter((op): op is FileOperation => op !== undefined);
  },
};

export const HISTORY_MIN = 10;
export const HISTORY_MAX = 1000;

export function clampHistory(value: number): number {
  if (!Number.isFinite(value)) {
    return 100;
  }
  return Math.min(HISTORY_MAX, Math.max(HISTORY_MIN, Math.round(value)));
}

export interface JournalOptions {
  enabled: boolean;
  maxEntries: number;
  now?: () => number;
}

export function createJournal(storage: KeyValueStore, options: JournalOptions) {
  const store = createVersionedStore(storage, journalSpec);
  const max = clampHistory(options.maxEntries);
  const now = options.now ?? Date.now;

  return {
    async record(input: {
      type: OperationType;
      label: string;
      items: OperationItem[];
      status?: OperationStatus;
      createdFolders?: string[];
    }) {
      if (!options.enabled) {
        return undefined;
      }
      const op: FileOperation = {
        id: randomUUID(),
        type: input.type,
        label: input.label,
        timestamp: now(),
        status: input.status ?? "completed",
        items: input.items,
        undoable: true,
        ...(input.createdFolders?.length ? { createdFolders: input.createdFolders } : {}),
      };
      await store.update((ops) => [op, ...ops].slice(0, max));
      return op;
    },
    async list(): Promise<FileOperation[]> {
      return store.read();
    },
    async latestUndoable(): Promise<FileOperation | undefined> {
      const ops = await store.read();
      return ops.find((op) => op.undoable && (op.status === "completed" || op.status === "partial"));
    },
    async get(id: string): Promise<FileOperation | undefined> {
      return (await store.read()).find((op) => op.id === id);
    },
    async setStatus(id: string, status: OperationStatus) {
      await store.update((ops) =>
        ops.map((op) => (op.id === id ? { ...op, status, undoable: status === "partial" ? op.undoable : false } : op)),
      );
    },
    async clear() {
      await store.clear();
    },
  };
}

export type Journal = ReturnType<typeof createJournal>;
