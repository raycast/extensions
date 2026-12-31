import { randomUUID } from "node:crypto";
import type { LocalStorage } from "@raycast/api";
import type { Cheatsheet, CheatsheetDraft, UpdateCheck } from "../domain/types";
import { applyCheatsheetUpdate, createCheatsheetRecord } from "../domain/records";
import { decodeStoredRecord, encodeStoredRecord } from "../domain/recordCodec";
import { validateDraft } from "../domain/validation";

export const RECORD_KEY_PREFIX = "cheatsheets:record:";

export interface StoredValueStore {
  allItems(): Promise<Record<string, LocalStorage.Value>>;
  getItem(key: string): Promise<LocalStorage.Value | undefined>;
  setItem(key: string, value: LocalStorage.Value): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface UnreadableRecord {
  key: string;
  reason: string;
}

export interface LibrarySnapshot {
  records: Cheatsheet[];
  unreadable: UnreadableRecord[];
}

export class RecordNotFoundError extends Error {
  constructor(id: string) {
    super(`Cheatsheet ${id} no longer exists.`);
    this.name = "RecordNotFoundError";
  }
}

export class RevisionConflictError extends Error {
  constructor(public readonly current: Cheatsheet) {
    super("This cheatsheet changed after the editor was opened.");
    this.name = "RevisionConflictError";
  }
}

export interface CheatsheetRepository {
  loadLibrary(): Promise<LibrarySnapshot>;
  get(id: string): Promise<Cheatsheet>;
  create(draft: CheatsheetDraft): Promise<Cheatsheet>;
  update(id: string, draft: CheatsheetDraft, expectedRevision: number): Promise<UpdateCheck>;
  overwrite(id: string, draft: CheatsheetDraft): Promise<UpdateCheck>;
  delete(id: string): Promise<void>;
}

export function createCheatsheetRepository(store: StoredValueStore): CheatsheetRepository {
  return {
    async loadLibrary() {
      const items = await store.allItems();
      const records: Cheatsheet[] = [];
      const unreadable: UnreadableRecord[] = [];

      for (const [key, value] of Object.entries(items)) {
        if (!key.startsWith(RECORD_KEY_PREFIX)) {
          continue;
        }
        const result = decodeStoredRecord(value);
        if (result.ok) {
          records.push(result.record);
        } else {
          unreadable.push({ key, reason: result.reason });
        }
      }

      return { records, unreadable };
    },

    async get(id) {
      const stored = await store.getItem(recordKey(id));
      if (stored === undefined) {
        throw new RecordNotFoundError(id);
      }
      const decoded = decodeStoredRecord(stored);
      if (!decoded.ok) {
        throw new Error(`Could not load this cheatsheet: ${decoded.reason}`);
      }
      return decoded.record;
    },

    async create(draft) {
      const validation = validateDraft(draft);
      if (!validation.ok) {
        throw new Error(`Could not save the cheatsheet: ${Object.values(validation.errors).join(" ")}`);
      }
      const id = randomUUID();
      const record = createCheatsheetRecord(id, validation.draft);
      await store.setItem(recordKey(id), encodeStoredRecord(record));
      return record;
    },

    async update(id, draft, expectedRevision) {
      const current = await loadValidatedRecord(store, id);
      if (current.revision !== expectedRevision) {
        throw new RevisionConflictError(current);
      }
      return saveUpdate(store, current, draft);
    },

    async overwrite(id, draft) {
      const current = await loadValidatedRecord(store, id);
      return saveUpdate(store, current, draft);
    },

    async delete(id) {
      await loadValidatedRecord(store, id);
      await store.removeItem(recordKey(id));
    },
  };
}

async function loadValidatedRecord(store: StoredValueStore, id: string): Promise<Cheatsheet> {
  const stored = await store.getItem(recordKey(id));
  if (stored === undefined) {
    throw new RecordNotFoundError(id);
  }
  const decoded = decodeStoredRecord(stored);
  if (!decoded.ok) {
    throw new Error(`Could not load this cheatsheet: ${decoded.reason}`);
  }
  return decoded.record;
}

async function saveUpdate(store: StoredValueStore, current: Cheatsheet, draft: CheatsheetDraft): Promise<UpdateCheck> {
  const validation = validateDraft(draft);
  if (!validation.ok) {
    throw new Error(`Could not update the cheatsheet: ${Object.values(validation.errors).join(" ")}`);
  }
  const check = applyCheatsheetUpdate(current, validation.draft);
  if (check.status === "unchanged") {
    return check;
  }
  await store.setItem(recordKey(current.id), encodeStoredRecord(check.record));
  return check;
}

function recordKey(id: string): string {
  return `${RECORD_KEY_PREFIX}${id}`;
}
