import { createHash } from "node:crypto";
import { containsSecretField } from "./validate";
import { readStoredProfile, validateProfileList, validateProfileRecord, type PasswordProfile } from "./profiles";

export const PROFILE_STORAGE_KEY = "password-generator:profiles";
export const PROFILE_DOCUMENT_VERSION = 2;

export type ProfileRevision = { tag: "missing" } | { tag: "string"; value: string } | { tag: "other" };

export type ProfileLoadResult =
  | { status: "missing"; revision: { tag: "missing" }; profiles: PasswordProfile[] }
  | { status: "valid"; revision: { tag: "string"; value: string }; profiles: PasswordProfile[] }
  | { status: "legacy"; revision: { tag: "string"; value: string }; profiles: PasswordProfile[] }
  | { status: "corrupt"; revision: ProfileRevision }
  | { status: "unsupported-version"; revision: { tag: "string"; value: string } };

export type ProfileStoreFailure =
  "conflict" | "invalid" | "read-only" | "corrupt" | "confirmation-required" | "not-corrupt" | "save";

export type ProfileSaveResult =
  | { ok: true; revision: { tag: "string"; value: string }; profiles: PasswordProfile[] }
  | { ok: false; reason: ProfileStoreFailure };

type StorageLike = {
  getItem: (key: string) => Promise<unknown>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

const MESSAGES: Record<ProfileStoreFailure, string> = {
  conflict: "Profiles changed elsewhere. Open them again, then retry.",
  invalid: "This profile configuration is invalid.",
  "read-only": "Saved profiles use an unsupported version.",
  corrupt: "Saved profiles are unreadable.",
  "confirmation-required": "Confirm before resetting saved profiles.",
  "not-corrupt": "Saved profiles do not need a reset.",
  save: "Could not save the profile.",
};

export function profileStoreMessage(reason: ProfileStoreFailure): string {
  return MESSAGES[reason];
}

export function profileMutationsAllowed(result: ProfileLoadResult): boolean {
  return result.status === "missing" || result.status === "valid";
}

function fingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function revisionOf(raw: unknown): ProfileRevision {
  if (raw === undefined || raw === null) {
    return { tag: "missing" };
  }
  if (typeof raw === "string") {
    return { tag: "string", value: fingerprint(raw) };
  }
  return { tag: "other" };
}

function sameRevision(left: ProfileRevision, right: ProfileRevision): boolean {
  if (left.tag !== right.tag) {
    return false;
  }
  if (left.tag === "string" && right.tag === "string") {
    return left.value === right.value;
  }
  return true;
}

function emptyDocument(): string {
  return JSON.stringify({ version: PROFILE_DOCUMENT_VERSION, profiles: [] });
}

export function serializeProfiles(profiles: readonly PasswordProfile[]): string {
  const validated = validateProfileList(profiles);
  if (!validated.ok) {
    throw new Error(profileStoreMessage("invalid"));
  }
  return JSON.stringify({ version: PROFILE_DOCUMENT_VERSION, profiles: validated.profiles });
}

function parseProfileDocument(raw: string): ProfileLoadResult {
  const revision = { tag: "string" as const, value: fingerprint(raw) };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "corrupt", revision };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { status: "corrupt", revision };
  }
  if (containsSecretField(parsed)) {
    return { status: "corrupt", revision };
  }
  const record = parsed as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 2 || !Object.hasOwn(record, "version") || !Object.hasOwn(record, "profiles")) {
    return { status: "corrupt", revision };
  }
  if (typeof record.version !== "number" || !Number.isInteger(record.version)) {
    return { status: "corrupt", revision };
  }
  if (record.version !== 1 && record.version !== PROFILE_DOCUMENT_VERSION) {
    return { status: "unsupported-version", revision };
  }
  if (!Array.isArray(record.profiles)) {
    return { status: "corrupt", revision };
  }
  const profiles: PasswordProfile[] = [];
  for (const entry of record.profiles) {
    const validated = record.version === 1 ? readStoredProfile(entry) : validateProfileRecord(entry);
    if (!validated.ok) {
      return { status: "corrupt", revision };
    }
    profiles.push(validated.profile);
  }
  const unique = validateProfileList(profiles);
  if (!unique.ok) {
    return { status: "corrupt", revision };
  }
  if (record.version === 1) {
    return { status: "legacy", revision, profiles: unique.profiles };
  }
  return { status: "valid", revision, profiles: unique.profiles };
}

export type ProfileStore = {
  load: () => Promise<ProfileLoadResult>;
  save: (expected: ProfileRevision, profiles: readonly PasswordProfile[]) => Promise<ProfileSaveResult>;
  resetCorrupt: (expected: ProfileRevision, confirmed: boolean) => Promise<ProfileSaveResult>;
};

export function createProfileStore(storage: StorageLike): ProfileStore {
  let tail: Promise<void> = Promise.resolve();
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const run = tail.then(work, work);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };

  const read = async (): Promise<{ revision: ProfileRevision; loaded: ProfileLoadResult }> => {
    let raw: unknown;
    try {
      raw = await storage.getItem(PROFILE_STORAGE_KEY);
    } catch {
      return { revision: { tag: "other" }, loaded: { status: "corrupt", revision: { tag: "other" } } };
    }
    const revision = revisionOf(raw);
    if (revision.tag === "missing") {
      return { revision, loaded: { status: "missing", revision, profiles: [] } };
    }
    if (revision.tag !== "string" || typeof raw !== "string") {
      return { revision, loaded: { status: "corrupt", revision } };
    }
    const loaded = parseProfileDocument(raw);
    if (loaded.status !== "legacy") {
      return { revision: loaded.revision, loaded };
    }
    try {
      const serial = serializeProfiles(loaded.profiles);
      await storage.setItem(PROFILE_STORAGE_KEY, serial);
      const revision = { tag: "string" as const, value: fingerprint(serial) };
      return { revision, loaded: { status: "valid", revision, profiles: loaded.profiles } };
    } catch {
      return {
        revision: loaded.revision,
        loaded: { status: "valid", revision: loaded.revision, profiles: loaded.profiles },
      };
    }
  };

  return {
    async load(): Promise<ProfileLoadResult> {
      return (await read()).loaded;
    },

    save(expected: ProfileRevision, profiles: readonly PasswordProfile[]): Promise<ProfileSaveResult> {
      return enqueue(async () => {
        const current = await read();
        if (!sameRevision(current.revision, expected)) {
          return { ok: false, reason: "conflict" };
        }
        if (current.loaded.status === "unsupported-version") {
          return { ok: false, reason: "read-only" };
        }
        if (current.loaded.status === "corrupt") {
          return { ok: false, reason: "corrupt" };
        }
        const validated = validateProfileList(profiles);
        if (!validated.ok) {
          return { ok: false, reason: "invalid" };
        }
        const serial = serializeProfiles(validated.profiles);
        try {
          await storage.setItem(PROFILE_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return { ok: true, revision: { tag: "string", value: fingerprint(serial) }, profiles: validated.profiles };
      });
    },

    resetCorrupt(expected: ProfileRevision, confirmed: boolean): Promise<ProfileSaveResult> {
      return enqueue(async () => {
        if (!confirmed) {
          return { ok: false, reason: "confirmation-required" };
        }
        const current = await read();
        if (!sameRevision(current.revision, expected)) {
          return { ok: false, reason: "conflict" };
        }
        if (current.loaded.status === "unsupported-version") {
          return { ok: false, reason: "read-only" };
        }
        if (current.loaded.status !== "corrupt") {
          return { ok: false, reason: "not-corrupt" };
        }
        const serial = emptyDocument();
        try {
          await storage.setItem(PROFILE_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return { ok: true, revision: { tag: "string", value: fingerprint(serial) }, profiles: [] };
      });
    },
  };
}
