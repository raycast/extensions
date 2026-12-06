import { validateBatchSize } from "./bulk";
import { isProfileReferenceId } from "./profile-meta";
import { containsSecretField } from "./validate";
import {
  createDocumentQueue,
  fingerprintDocument,
  hasDangerousKey,
  isRecord,
  revisionOfStoredValue,
  sameDocumentRevision,
  type DocumentRevision,
  type VersionedStorage,
} from "./versioned-document";

export const BATCH_STORAGE_KEY = "password-generator:batch";
export const BATCH_DOCUMENT_VERSION = 1;
export const MAX_BATCH_PRESETS = 20;

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FORMATS = ["newline", "comma", "space", "custom", "json", "csv", "csv-safe"] as const;

export type BatchFormat = (typeof FORMATS)[number];

export type BatchSource = { kind: "current" } | { kind: "profile"; id: string };

export type BatchPreset = {
  id: string;
  name: string;
  source: BatchSource;
  count: number;
  format: BatchFormat;
  delimiter: string;
  numbering: boolean;
  visible: boolean;
};

export type BatchSettings = {
  presets: BatchPreset[];
};

export type BatchFailure =
  "conflict" | "invalid" | "read-only" | "corrupt" | "confirmation-required" | "not-corrupt" | "save";

export type BatchLoadResult =
  | { status: "missing"; revision: { tag: "missing" }; settings: BatchSettings }
  | { status: "valid"; revision: { tag: "string"; value: string }; settings: BatchSettings }
  | { status: "corrupt"; revision: DocumentRevision }
  | { status: "unsupported-version"; revision: { tag: "string"; value: string } };

export type BatchSaveResult =
  | { ok: true; revision: { tag: "string"; value: string }; settings: BatchSettings }
  | { ok: false; reason: BatchFailure };

const MESSAGES: Record<BatchFailure, string> = {
  conflict: "Batch presets changed elsewhere. Open them again, then retry.",
  invalid: "This batch preset is invalid.",
  "read-only": "Batch presets use an unsupported version.",
  corrupt: "Batch presets are unreadable.",
  "confirmation-required": "Confirm before resetting batch presets.",
  "not-corrupt": "Batch presets do not need a reset.",
  save: "Could not save the batch preset.",
};

export function batchMessage(reason: BatchFailure): string {
  return MESSAGES[reason];
}

export function createDefaultBatchSettings(): BatchSettings {
  return { presets: [] };
}

function validName(name: string): boolean {
  const trimmed = name.trim();
  const length = Array.from(trimmed).length;
  return length >= 1 && length <= 40 && ![...trimmed].some((character) => character.charCodeAt(0) < 0x20);
}

function validDelimiter(value: string): boolean {
  const length = Array.from(value).length;
  return length >= 1 && length <= 16 && ![...value].some((character) => character.charCodeAt(0) < 0x20);
}

function parseSource(value: unknown): BatchSource | null {
  if (!isRecord(value) || hasDangerousKey(value)) {
    return null;
  }
  const keys = Object.keys(value);
  if (keys.length === 1 && value.kind === "current") {
    return { kind: "current" };
  }
  if (keys.length === 2 && value.kind === "profile" && typeof value.id === "string" && isProfileReferenceId(value.id)) {
    return { kind: "profile", id: value.id };
  }
  return null;
}

export function validateBatchPreset(input: unknown): { ok: true; preset: BatchPreset } | { ok: false } {
  if (!isRecord(input) || hasDangerousKey(input) || containsSecretField(input)) {
    return { ok: false };
  }
  const keys = Object.keys(input);
  const expected = ["id", "name", "source", "count", "format", "delimiter", "numbering", "visible"];
  if (keys.length !== expected.length || expected.some((key) => !Object.hasOwn(input, key))) {
    return { ok: false };
  }
  if (
    typeof input.id !== "string" ||
    !USER_ID.test(input.id) ||
    typeof input.name !== "string" ||
    !validName(input.name)
  ) {
    return { ok: false };
  }
  if (typeof input.count !== "number" || !validateBatchSize(input.count)) {
    return { ok: false };
  }
  if (typeof input.format !== "string" || !FORMATS.includes(input.format as BatchFormat)) {
    return { ok: false };
  }
  if (typeof input.delimiter !== "string" || !validDelimiter(input.delimiter)) {
    return { ok: false };
  }
  if (typeof input.numbering !== "boolean" || typeof input.visible !== "boolean") {
    return { ok: false };
  }
  const source = parseSource(input.source);
  if (!source) {
    return { ok: false };
  }
  return {
    ok: true,
    preset: {
      id: input.id,
      name: input.name.trim(),
      source,
      count: input.count,
      format: input.format as BatchFormat,
      delimiter: input.delimiter,
      numbering: input.numbering,
      visible: input.visible,
    },
  };
}

export function validateBatchSettings(input: unknown): { ok: true; settings: BatchSettings } | { ok: false } {
  if (!isRecord(input) || hasDangerousKey(input) || containsSecretField(input)) {
    return { ok: false };
  }
  const keys = Object.keys(input);
  if (keys.length !== 1 || !Object.hasOwn(input, "presets") || !Array.isArray(input.presets)) {
    return { ok: false };
  }
  if (input.presets.length > MAX_BATCH_PRESETS) {
    return { ok: false };
  }
  const presets: BatchPreset[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const entry of input.presets) {
    const preset = validateBatchPreset(entry);
    if (!preset.ok) {
      return { ok: false };
    }
    const name = preset.preset.name.toLocaleLowerCase("en-US");
    if (ids.has(preset.preset.id) || names.has(name)) {
      return { ok: false };
    }
    ids.add(preset.preset.id);
    names.add(name);
    presets.push(preset.preset);
  }
  return { ok: true, settings: { presets } };
}

export function serializeBatchSettings(settings: BatchSettings): string {
  const validated = validateBatchSettings(settings);
  if (!validated.ok) {
    throw new Error(batchMessage("invalid"));
  }
  return JSON.stringify({ version: BATCH_DOCUMENT_VERSION, presets: validated.settings.presets });
}

function parseBatchDocument(raw: string): BatchLoadResult {
  const revision = { tag: "string" as const, value: fingerprintDocument(raw) };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "corrupt", revision };
  }
  if (!isRecord(parsed) || hasDangerousKey(parsed) || containsSecretField(parsed)) {
    return { status: "corrupt", revision };
  }
  const keys = Object.keys(parsed);
  if (keys.length !== 2 || !Object.hasOwn(parsed, "version") || !Object.hasOwn(parsed, "presets")) {
    return { status: "corrupt", revision };
  }
  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version)) {
    return { status: "corrupt", revision };
  }
  if (parsed.version !== BATCH_DOCUMENT_VERSION) {
    return { status: "unsupported-version", revision };
  }
  const validated = validateBatchSettings({ presets: parsed.presets });
  if (!validated.ok) {
    return { status: "corrupt", revision };
  }
  return { status: "valid", revision, settings: validated.settings };
}

export type BatchStore = {
  load: () => Promise<BatchLoadResult>;
  save: (expected: DocumentRevision, settings: BatchSettings) => Promise<BatchSaveResult>;
  resetCorrupt: (expected: DocumentRevision, confirmed: boolean) => Promise<BatchSaveResult>;
};

export function createBatchStore(storage: VersionedStorage): BatchStore {
  const enqueue = createDocumentQueue();

  const read = async (): Promise<BatchLoadResult> => {
    let raw: unknown;
    try {
      raw = await storage.getItem(BATCH_STORAGE_KEY);
    } catch {
      return { status: "corrupt", revision: { tag: "other" } };
    }
    const revision = revisionOfStoredValue(raw);
    if (revision.tag === "missing") {
      return { status: "missing", revision, settings: createDefaultBatchSettings() };
    }
    if (revision.tag !== "string" || typeof raw !== "string") {
      return { status: "corrupt", revision };
    }
    return parseBatchDocument(raw);
  };

  return {
    load(): Promise<BatchLoadResult> {
      return enqueue(read);
    },

    save(expected: DocumentRevision, settings: BatchSettings): Promise<BatchSaveResult> {
      return enqueue(async () => {
        const current = await read();
        if (!sameDocumentRevision(current.revision, expected)) {
          return { ok: false, reason: "conflict" };
        }
        if (current.status === "unsupported-version") {
          return { ok: false, reason: "read-only" };
        }
        if (current.status === "corrupt") {
          return { ok: false, reason: "corrupt" };
        }
        const validated = validateBatchSettings(settings);
        if (!validated.ok) {
          return { ok: false, reason: "invalid" };
        }
        const serial = serializeBatchSettings(validated.settings);
        try {
          await storage.setItem(BATCH_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return {
          ok: true,
          revision: { tag: "string", value: fingerprintDocument(serial) },
          settings: validated.settings,
        };
      });
    },

    resetCorrupt(expected: DocumentRevision, confirmed: boolean): Promise<BatchSaveResult> {
      return enqueue(async () => {
        if (!confirmed) {
          return { ok: false, reason: "confirmation-required" };
        }
        const current = await read();
        if (!sameDocumentRevision(current.revision, expected)) {
          return { ok: false, reason: "conflict" };
        }
        if (current.status === "unsupported-version") {
          return { ok: false, reason: "read-only" };
        }
        if (current.status !== "corrupt") {
          return { ok: false, reason: "not-corrupt" };
        }
        const serial = serializeBatchSettings(createDefaultBatchSettings());
        try {
          await storage.setItem(BATCH_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return {
          ok: true,
          revision: { tag: "string", value: fingerprintDocument(serial) },
          settings: createDefaultBatchSettings(),
        };
      });
    },
  };
}

export function upsertBatchPreset(settings: BatchSettings, preset: BatchPreset): BatchSettings | null {
  const without = settings.presets.filter((item) => item.id !== preset.id);
  const next = validateBatchSettings({ presets: [...without, preset] });
  return next.ok ? next.settings : null;
}

export function deleteBatchPreset(settings: BatchSettings, id: string): BatchSettings {
  return { presets: settings.presets.filter((preset) => preset.id !== id) };
}
