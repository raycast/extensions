import { builtinProfiles, isBuiltinProfileId, type PasswordProfile } from "./profiles";
import { type QuickCommandMode } from "./types";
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

export const PROFILE_META_STORAGE_KEY = "password-generator:profile-meta";
export const PROFILE_META_VERSION = 1;

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUILTIN_ID = /^builtin:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_REFERENCES = 128;

export type ProfileListSort = "name" | "type";

export type ProfileDefaults = {
  random: string | null;
  memorable: string | null;
  pin: string | null;
};

export type ProfileMeta = {
  favorites: string[];
  pinned: string[];
  defaults: ProfileDefaults;
  listSort: ProfileListSort;
};

export type ProfileMetaFailure =
  "conflict" | "invalid" | "read-only" | "corrupt" | "confirmation-required" | "not-corrupt" | "save";

export type ProfileMetaLoadResult =
  | { status: "missing"; revision: { tag: "missing" }; meta: ProfileMeta }
  | { status: "valid"; revision: { tag: "string"; value: string }; meta: ProfileMeta }
  | { status: "corrupt"; revision: DocumentRevision }
  | { status: "unsupported-version"; revision: { tag: "string"; value: string } };

export type ProfileMetaSaveResult =
  | { ok: true; revision: { tag: "string"; value: string }; meta: ProfileMeta }
  | { ok: false; reason: ProfileMetaFailure };

const MESSAGES: Record<ProfileMetaFailure, string> = {
  conflict: "Profile preferences changed elsewhere. Open them again, then retry.",
  invalid: "These profile preferences are invalid.",
  "read-only": "Profile preferences use an unsupported version.",
  corrupt: "Profile preferences are unreadable.",
  "confirmation-required": "Confirm before resetting profile preferences.",
  "not-corrupt": "Profile preferences do not need a reset.",
  save: "Could not save profile preferences.",
};

export function profileMetaMessage(reason: ProfileMetaFailure): string {
  return MESSAGES[reason];
}

export function createDefaultProfileMeta(): ProfileMeta {
  return {
    favorites: [],
    pinned: [],
    defaults: { random: null, memorable: null, pin: null },
    listSort: "name",
  };
}

export function isProfileReferenceId(id: string): boolean {
  return USER_ID.test(id) || BUILTIN_ID.test(id);
}

function cloneMeta(meta: ProfileMeta): ProfileMeta {
  return {
    favorites: [...meta.favorites],
    pinned: [...meta.pinned],
    defaults: { ...meta.defaults },
    listSort: meta.listSort,
  };
}

function uniqueIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > MAX_REFERENCES) {
    return null;
  }
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || !isProfileReferenceId(entry) || seen.has(entry)) {
      return null;
    }
    seen.add(entry);
    ids.push(entry);
  }
  return ids;
}

function optionalId(value: unknown): string | null | undefined {
  if (value === null) {
    return null;
  }
  if (typeof value === "string" && isProfileReferenceId(value)) {
    return value;
  }
  return undefined;
}

export function validateProfileMeta(input: unknown): { ok: true; meta: ProfileMeta } | { ok: false } {
  if (!isRecord(input) || hasDangerousKey(input) || containsSecretField(input)) {
    return { ok: false };
  }
  const keys = Object.keys(input);
  if (
    keys.length !== 4 ||
    !Object.hasOwn(input, "favorites") ||
    !Object.hasOwn(input, "pinned") ||
    !Object.hasOwn(input, "defaults") ||
    !Object.hasOwn(input, "listSort")
  ) {
    return { ok: false };
  }
  const favorites = uniqueIds(input.favorites);
  const pinned = uniqueIds(input.pinned);
  if (!favorites || !pinned || (input.listSort !== "name" && input.listSort !== "type") || !isRecord(input.defaults)) {
    return { ok: false };
  }
  const defaults = input.defaults;
  const defaultKeys = Object.keys(defaults);
  if (
    defaultKeys.length !== 3 ||
    !Object.hasOwn(defaults, "random") ||
    !Object.hasOwn(defaults, "memorable") ||
    !Object.hasOwn(defaults, "pin")
  ) {
    return { ok: false };
  }
  const random = optionalId(defaults.random);
  const memorable = optionalId(defaults.memorable);
  const pin = optionalId(defaults.pin);
  if (random === undefined || memorable === undefined || pin === undefined) {
    return { ok: false };
  }
  return { ok: true, meta: { favorites, pinned, defaults: { random, memorable, pin }, listSort: input.listSort } };
}

export function serializeProfileMeta(meta: ProfileMeta): string {
  const validated = validateProfileMeta(meta);
  if (!validated.ok) {
    throw new Error(profileMetaMessage("invalid"));
  }
  return JSON.stringify({ version: PROFILE_META_VERSION, ...validated.meta });
}

function parseMetaDocument(raw: string): ProfileMetaLoadResult {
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
  if (
    keys.length !== 5 ||
    !Object.hasOwn(parsed, "version") ||
    !Object.hasOwn(parsed, "favorites") ||
    !Object.hasOwn(parsed, "pinned") ||
    !Object.hasOwn(parsed, "defaults") ||
    !Object.hasOwn(parsed, "listSort")
  ) {
    return { status: "corrupt", revision };
  }
  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version)) {
    return { status: "corrupt", revision };
  }
  if (parsed.version !== PROFILE_META_VERSION) {
    return { status: "unsupported-version", revision };
  }
  const validated = validateProfileMeta({
    favorites: parsed.favorites,
    pinned: parsed.pinned,
    defaults: parsed.defaults,
    listSort: parsed.listSort,
  });
  if (!validated.ok) {
    return { status: "corrupt", revision };
  }
  return { status: "valid", revision, meta: validated.meta };
}

export type ProfileMetaStore = {
  load: () => Promise<ProfileMetaLoadResult>;
  save: (expected: DocumentRevision, meta: ProfileMeta) => Promise<ProfileMetaSaveResult>;
  resetCorrupt: (expected: DocumentRevision, confirmed: boolean) => Promise<ProfileMetaSaveResult>;
};

export function createProfileMetaStore(storage: VersionedStorage): ProfileMetaStore {
  const enqueue = createDocumentQueue();

  const read = async (): Promise<ProfileMetaLoadResult> => {
    let raw: unknown;
    try {
      raw = await storage.getItem(PROFILE_META_STORAGE_KEY);
    } catch {
      return { status: "corrupt", revision: { tag: "other" } };
    }
    const revision = revisionOfStoredValue(raw);
    if (revision.tag === "missing") {
      return { status: "missing", revision, meta: createDefaultProfileMeta() };
    }
    if (revision.tag !== "string" || typeof raw !== "string") {
      return { status: "corrupt", revision };
    }
    return parseMetaDocument(raw);
  };

  return {
    load(): Promise<ProfileMetaLoadResult> {
      return enqueue(read);
    },

    save(expected: DocumentRevision, meta: ProfileMeta): Promise<ProfileMetaSaveResult> {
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
        const validated = validateProfileMeta(meta);
        if (!validated.ok) {
          return { ok: false, reason: "invalid" };
        }
        const serial = serializeProfileMeta(validated.meta);
        try {
          await storage.setItem(PROFILE_META_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return { ok: true, revision: { tag: "string", value: fingerprintDocument(serial) }, meta: validated.meta };
      });
    },

    resetCorrupt(expected: DocumentRevision, confirmed: boolean): Promise<ProfileMetaSaveResult> {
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
        const serial = serializeProfileMeta(createDefaultProfileMeta());
        try {
          await storage.setItem(PROFILE_META_STORAGE_KEY, serial);
        } catch {
          return { ok: false, reason: "save" };
        }
        return {
          ok: true,
          revision: { tag: "string", value: fingerprintDocument(serial) },
          meta: createDefaultProfileMeta(),
        };
      });
    },
  };
}

export function withFavorite(meta: ProfileMeta, id: string, favorite: boolean): ProfileMeta {
  const next = cloneMeta(meta);
  next.favorites = next.favorites.filter((entry) => entry !== id);
  if (favorite) {
    next.favorites.push(id);
  }
  return next;
}

export function withPinned(meta: ProfileMeta, id: string, pinned: boolean): ProfileMeta {
  const next = cloneMeta(meta);
  next.pinned = next.pinned.filter((entry) => entry !== id);
  if (pinned) {
    next.pinned.push(id);
  }
  return next;
}

export function withDefault(meta: ProfileMeta, mode: QuickCommandMode, id: string | null): ProfileMeta {
  const next = cloneMeta(meta);
  next.defaults[mode] = id;
  return next;
}

export function withListSort(meta: ProfileMeta, listSort: ProfileListSort): ProfileMeta {
  return { ...cloneMeta(meta), listSort };
}

export function withoutProfileReference(meta: ProfileMeta, id: string): ProfileMeta {
  const next = withFavorite(withPinned(meta, id, false), id, false);
  const defaults = { ...next.defaults };
  if (defaults.random === id) {
    defaults.random = null;
  }
  if (defaults.memorable === id) {
    defaults.memorable = null;
  }
  if (defaults.pin === id) {
    defaults.pin = null;
  }
  return { ...next, defaults };
}

export function resolveDefaultProfile(
  meta: ProfileMeta,
  mode: QuickCommandMode,
  profiles: readonly PasswordProfile[],
): PasswordProfile | null {
  const id = meta.defaults[mode];
  if (!id) {
    return null;
  }
  const profile = profiles.find((item) => item.id === id);
  if (!profile || profile.type !== mode) {
    return null;
  }
  return profile;
}

export function profileSection(
  profile: PasswordProfile,
  meta: ProfileMeta,
): "pinned" | "favorites" | "builtin" | "saved" {
  if (meta.pinned.includes(profile.id)) {
    return "pinned";
  }
  if (meta.favorites.includes(profile.id)) {
    return "favorites";
  }
  if (isBuiltinProfileId(profile.id)) {
    return "builtin";
  }
  return "saved";
}

export function sortProfiles(profiles: readonly PasswordProfile[], listSort: ProfileListSort): PasswordProfile[] {
  return [...profiles].sort((left, right) => {
    if (listSort === "type" && left.type !== right.type) {
      return left.type.localeCompare(right.type, "en-US");
    }
    return left.name.localeCompare(right.name, "en-US", { sensitivity: "base" });
  });
}

export function allProfiles(saved: readonly PasswordProfile[]): PasswordProfile[] {
  return [...builtinProfiles(), ...saved];
}
