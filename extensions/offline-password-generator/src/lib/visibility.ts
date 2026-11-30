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

export const VISIBILITY_STORAGE_KEY = "password-generator:visibility";
export const VISIBILITY_VERSION = 1;

export type VisibilityPreferences = {
  random: boolean;
  memorable: boolean;
  pin: boolean;
  bulk: boolean;
  developer: boolean;
  strength: boolean;
};

export type VisibilitySurface = keyof VisibilityPreferences;

export type VisibilityFailure =
  "conflict" | "invalid" | "read-only" | "corrupt" | "confirmation-required" | "not-corrupt" | "save";

export type VisibilityLoadResult =
  | { status: "missing"; revision: { tag: "missing" }; preferences: VisibilityPreferences }
  | { status: "valid"; revision: { tag: "string"; value: string }; preferences: VisibilityPreferences }
  | { status: "corrupt"; revision: DocumentRevision }
  | { status: "unsupported-version"; revision: { tag: "string"; value: string } };

export type VisibilitySaveResult =
  | { ok: true; revision: { tag: "string"; value: string }; preferences: VisibilityPreferences }
  | { ok: false; reason: VisibilityFailure };

const KEYS: readonly VisibilitySurface[] = ["random", "memorable", "pin", "bulk", "developer", "strength"];

const MESSAGES: Record<VisibilityFailure, string> = {
  conflict: "Visibility preferences changed elsewhere. Open them again, then retry.",
  invalid: "These visibility preferences are invalid.",
  "read-only": "Visibility preferences use an unsupported version.",
  corrupt: "Visibility preferences are unreadable.",
  "confirmation-required": "Confirm before resetting visibility preferences.",
  "not-corrupt": "Visibility preferences do not need a reset.",
  save: "Could not save visibility preferences.",
};

export function visibilityMessage(reason: VisibilityFailure): string {
  return MESSAGES[reason];
}

export function createDefaultVisibility(): VisibilityPreferences {
  return {
    random: true,
    memorable: true,
    pin: true,
    bulk: true,
    developer: false,
    strength: false,
  };
}

export function validateVisibility(input: unknown): { ok: true; preferences: VisibilityPreferences } | { ok: false } {
  if (!isRecord(input) || hasDangerousKey(input) || containsSecretField(input)) {
    return { ok: false };
  }
  const keys = Object.keys(input);
  if (keys.length !== KEYS.length || KEYS.some((key) => !Object.hasOwn(input, key))) {
    return { ok: false };
  }
  const preferences = createDefaultVisibility();
  for (const key of KEYS) {
    if (typeof input[key] !== "boolean") {
      return { ok: false };
    }
    preferences[key] = input[key];
  }
  return { ok: true, preferences };
}

export function serializeVisibility(preferences: VisibilityPreferences): string {
  const validated = validateVisibility(preferences);
  if (!validated.ok) {
    throw new Error(visibilityMessage("invalid"));
  }
  return JSON.stringify({ version: VISIBILITY_VERSION, ...validated.preferences });
}

export function sessionVisibility(preference: boolean, session: boolean | null): boolean {
  return session ?? preference;
}

function parseVisibilityDocument(raw: string): VisibilityLoadResult {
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
  if (keys.length !== KEYS.length + 1 || !Object.hasOwn(parsed, "version")) {
    return { status: "corrupt", revision };
  }
  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version)) {
    return { status: "corrupt", revision };
  }
  if (parsed.version !== VISIBILITY_VERSION) {
    return { status: "unsupported-version", revision };
  }
  const preferences: Record<string, unknown> = {};
  for (const key of KEYS) {
    preferences[key] = parsed[key];
  }
  const validated = validateVisibility(preferences);
  if (!validated.ok) {
    return { status: "corrupt", revision };
  }
  return { status: "valid", revision, preferences: validated.preferences };
}

export type VisibilityStore = {
  load: () => Promise<VisibilityLoadResult>;
  save: (expected: DocumentRevision, preferences: VisibilityPreferences) => Promise<VisibilitySaveResult>;
  resetCorrupt: (expected: DocumentRevision, confirmed: boolean) => Promise<VisibilitySaveResult>;
};

export function createVisibilityStore(storage: VersionedStorage): VisibilityStore {
  const enqueue = createDocumentQueue();

  const read = async (): Promise<VisibilityLoadResult> => {
    let raw: unknown;
    try {
      raw = await storage.getItem(VISIBILITY_STORAGE_KEY);
    } catch {
      return { status: "corrupt", revision: { tag: "other" } };
    }
    const revision = revisionOfStoredValue(raw);
    if (revision.tag === "missing") {
      return { status: "missing", revision, preferences: createDefaultVisibility() };
    }
    if (revision.tag !== "string" || typeof raw !== "string") {
      return { status: "corrupt", revision };
    }
    return parseVisibilityDocument(raw);
  };

  return {
    load(): Promise<VisibilityLoadResult> {
      return enqueue(read);
    },

    save(expected: DocumentRevision, preferences: VisibilityPreferences): Promise<VisibilitySaveResult> {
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
        const validated = validateVisibility(preferences);
        if (!validated.ok) {
          return { ok: false, reason: "invalid" };
        }
        const serial = serializeVisibility(validated.preferences);
        try {
          await storage.setItem(VISIBILITY_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return {
          ok: true,
          revision: { tag: "string", value: fingerprintDocument(serial) },
          preferences: validated.preferences,
        };
      });
    },

    resetCorrupt(expected: DocumentRevision, confirmed: boolean): Promise<VisibilitySaveResult> {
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
        const serial = serializeVisibility(createDefaultVisibility());
        try {
          await storage.setItem(VISIBILITY_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return {
          ok: true,
          revision: { tag: "string", value: fingerprintDocument(serial) },
          preferences: createDefaultVisibility(),
        };
      });
    },
  };
}
