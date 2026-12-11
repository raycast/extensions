import { closeSync, openSync, readSync, statSync } from "node:fs";
import {
  acceptsProfileCount,
  builtinProfiles,
  isBuiltinProfileId,
  PROFILE_LIMIT_MESSAGE,
  suggestProfileCopyName,
  validateProfileList,
  validateProfileRecord,
  readStoredProfile,
  type PasswordProfile,
} from "./profiles";
import { isProfileReferenceId, validateProfileMeta, type ProfileDefaults, type ProfileMeta } from "./profile-meta";
import { type PasswordType, type QuickCommandMode } from "./types";
import { containsSecretField } from "./validate";
import { readTransferVisibility, type VisibilityPreferences } from "./visibility";
import { hasDangerousKey, isRecord } from "./versioned-document";

export const TRANSFER_VERSION = 2;
export const TRANSFER_KIND = "offline-password-generator-profiles";
export const MAX_IMPORT_BYTES = 64 * 1024;
export const MAX_IMPORT_PROFILES = 50;

export const IMPORT_INVALID = "This import could not be read.";
export const IMPORT_UNSUPPORTED = "This import uses an unsupported version.";
export const IMPORT_TOO_LARGE = "This import is too large.";
export const IMPORT_FORBIDDEN = "This import contains a field that is not allowed.";
export const IMPORT_TOO_MANY = "This import contains too many profiles.";
export const IMPORT_CONFLICT = "A profile in this import conflicts with one you already have.";
export const PARTIAL_IMPORT_MESSAGE = "Profiles were imported. Favorites, pins, and defaults could not be saved.";

export type TransferMetadata = {
  favorites: string[];
  pinned: string[];
  defaults: ProfileDefaults;
  visibility: VisibilityPreferences | null;
};

export type ParsedTransfer = {
  profiles: PasswordProfile[];
  metadata: TransferMetadata | null;
};

export type ImportAction = "skip" | "add" | "copy" | "rename" | "replace";

export type ImportChoice = {
  id: string;
  action: ImportAction;
  name?: string;
  newId?: string;
};

export type PlannedImport = {
  profiles: PasswordProfile[];
  meta: ProfileMeta | null;
  visibility: VisibilityPreferences | null;
  lines: string[];
};

const MODES: readonly QuickCommandMode[] = ["random", "memorable", "pin"];

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

function sameMeta(left: ProfileMeta, right: ProfileMeta): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function cloneMeta(meta: ProfileMeta): ProfileMeta {
  return {
    favorites: [...meta.favorites],
    pinned: [...meta.pinned],
    defaults: { ...meta.defaults },
    listSort: meta.listSort,
  };
}

function profileMode(profiles: readonly PasswordProfile[], id: string): PasswordType | null {
  return profiles.find((profile) => profile.id === id)?.type ?? null;
}

function allowedReference(id: string, profiles: readonly PasswordProfile[]): boolean {
  if (profiles.some((profile) => profile.id === id)) {
    return true;
  }
  return isBuiltinProfileId(id) && builtinProfiles().some((profile) => profile.id === id);
}

function parseMetadata(value: unknown, profiles: readonly PasswordProfile[]): TransferMetadata | null {
  if (!isRecord(value) || hasDangerousKey(value) || containsSecretField(value)) {
    return null;
  }
  const keys = Object.keys(value);
  const allowed = new Set(["favorites", "pinned", "defaults", "visibility"]);
  if (
    keys.length === 0 ||
    keys.some((key) => !allowed.has(key)) ||
    !keys.includes("favorites") ||
    !keys.includes("pinned") ||
    !keys.includes("defaults")
  ) {
    return null;
  }
  const validated = validateProfileMeta({
    favorites: value.favorites,
    pinned: value.pinned,
    defaults: value.defaults,
    listSort: "name",
  });
  if (!validated.ok) {
    return null;
  }
  const ids = [
    ...validated.meta.favorites,
    ...validated.meta.pinned,
    ...MODES.map((mode) => validated.meta.defaults[mode]),
  ];
  if (ids.some((id) => id !== null && !allowedReference(id, profiles))) {
    return null;
  }
  for (const mode of MODES) {
    const id = validated.meta.defaults[mode];
    if (id === null) {
      continue;
    }
    const type = profileMode([...builtinProfiles(), ...profiles], id);
    if (type !== mode) {
      return null;
    }
  }
  let visibility: VisibilityPreferences | null = null;
  if (Object.hasOwn(value, "visibility")) {
    const parsed = readTransferVisibility(value.visibility);
    if (!parsed.ok) {
      return null;
    }
    visibility = parsed.preferences;
  }
  return {
    favorites: validated.meta.favorites,
    pinned: validated.meta.pinned,
    defaults: validated.meta.defaults,
    visibility,
  };
}

export function parseProfileTransfer(
  raw: string,
): { ok: true; document: ParsedTransfer } | { ok: false; message: string } {
  if (Buffer.byteLength(raw, "utf8") > MAX_IMPORT_BYTES) {
    return fail(IMPORT_TOO_LARGE);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail(IMPORT_INVALID);
  }
  if (!isRecord(parsed) || Array.isArray(parsed)) {
    return fail(IMPORT_INVALID);
  }
  if (hasDangerousKey(parsed) || containsSecretField(parsed)) {
    return fail(IMPORT_FORBIDDEN);
  }
  const keys = Object.keys(parsed);
  const allowed = new Set(["version", "kind", "profiles", "metadata"]);
  if (
    keys.some((key) => !allowed.has(key)) ||
    !Object.hasOwn(parsed, "version") ||
    !Object.hasOwn(parsed, "kind") ||
    !Object.hasOwn(parsed, "profiles")
  ) {
    return fail(IMPORT_INVALID);
  }
  if (typeof parsed.version !== "number" || !Number.isInteger(parsed.version)) {
    return fail(IMPORT_INVALID);
  }
  if ((parsed.version !== 1 && parsed.version !== TRANSFER_VERSION) || parsed.kind !== TRANSFER_KIND) {
    return fail(IMPORT_UNSUPPORTED);
  }
  if (!Array.isArray(parsed.profiles) || parsed.profiles.length > MAX_IMPORT_PROFILES) {
    return fail(parsed.profiles && Array.isArray(parsed.profiles) ? IMPORT_TOO_MANY : IMPORT_INVALID);
  }
  const profiles: PasswordProfile[] = [];
  for (const entry of parsed.profiles) {
    const profile = parsed.version === 1 ? readStoredProfile(entry) : validateProfileRecord(entry);
    if (!profile.ok) {
      return fail(IMPORT_INVALID);
    }
    profiles.push(profile.profile);
  }
  const unique = validateProfileList(profiles);
  if (!unique.ok) {
    return fail(IMPORT_INVALID);
  }
  let metadata: TransferMetadata | null = null;
  if (Object.hasOwn(parsed, "metadata")) {
    metadata = parseMetadata(parsed.metadata, unique.profiles);
    if (!metadata) {
      return fail(IMPORT_INVALID);
    }
  }
  return { ok: true, document: { profiles: unique.profiles, metadata } };
}

export function readImportFile(path: string): { ok: true; text: string } | { ok: false; message: string } {
  let size = 0;
  try {
    const info = statSync(path);
    if (!info.isFile()) {
      return fail(IMPORT_INVALID);
    }
    size = info.size;
  } catch {
    return fail(IMPORT_INVALID);
  }
  if (size > MAX_IMPORT_BYTES) {
    return fail(IMPORT_TOO_LARGE);
  }
  let fd: number | null = null;
  try {
    fd = openSync(path, "r");
    const buffer = Buffer.alloc(size);
    const bytes = readSync(fd, buffer, 0, size, 0);
    if (bytes !== size) {
      return fail(IMPORT_INVALID);
    }
    return { ok: true, text: buffer.toString("utf8") };
  } catch {
    return fail(IMPORT_INVALID);
  } finally {
    if (fd !== null) {
      closeSync(fd);
    }
  }
}

function exportedMetadata(
  profiles: readonly PasswordProfile[],
  meta: ProfileMeta,
  visibility: VisibilityPreferences | null,
): TransferMetadata {
  const ids = new Set(profiles.map((profile) => profile.id));
  const keep = (id: string) =>
    ids.has(id) || (isBuiltinProfileId(id) && builtinProfiles().some((profile) => profile.id === id));
  const defaults: ProfileDefaults = { random: null, memorable: null, pin: null };
  for (const mode of MODES) {
    const id = meta.defaults[mode];
    const type = id ? profileMode([...builtinProfiles(), ...profiles], id) : null;
    defaults[mode] = id && keep(id) && type === mode ? id : null;
  }
  return {
    favorites: meta.favorites.filter(keep),
    pinned: meta.pinned.filter(keep),
    defaults,
    visibility,
  };
}

export function serializeProfileTransfer(
  profiles: readonly PasswordProfile[],
  metadata: { meta: ProfileMeta; visibility: VisibilityPreferences | null } | null,
): { ok: true; text: string } | { ok: false; message: string } {
  const validated = validateProfileList(profiles);
  if (!validated.ok) {
    return fail(validated.message);
  }
  const document: Record<string, unknown> = {
    version: TRANSFER_VERSION,
    kind: TRANSFER_KIND,
    profiles: validated.profiles,
  };
  if (metadata) {
    const transfer = exportedMetadata(validated.profiles, metadata.meta, metadata.visibility);
    const body: Record<string, unknown> = {
      favorites: transfer.favorites,
      pinned: transfer.pinned,
      defaults: transfer.defaults,
    };
    if (transfer.visibility) {
      body.visibility = transfer.visibility;
    }
    document.metadata = body;
  }
  const text = JSON.stringify(document);
  if (containsSecretField(JSON.parse(text))) {
    return fail(IMPORT_FORBIDDEN);
  }
  return { ok: true, text };
}

function addUnique(values: string[], id: string): string[] {
  return values.includes(id) ? values : [...values, id];
}

function clearInvalidDefaults(meta: ProfileMeta, profiles: readonly PasswordProfile[]): ProfileMeta {
  const next = cloneMeta(meta);
  const known = [...builtinProfiles(), ...profiles];
  for (const mode of MODES) {
    const id = next.defaults[mode];
    const profile = id ? known.find((item) => item.id === id) : null;
    if (id && (!profile || profile.type !== mode)) {
      next.defaults[mode] = null;
    }
  }
  return next;
}

export function planProfileImport(input: {
  existing: readonly PasswordProfile[];
  existingMeta: ProfileMeta;
  incoming: ParsedTransfer;
  choices: readonly ImportChoice[];
  applyMetadata: boolean;
}): { ok: true; plan: PlannedImport } | { ok: false; message: string } {
  const choices = new Map<string, ImportChoice>();
  for (const choice of input.choices) {
    if (choices.has(choice.id)) {
      return fail(IMPORT_INVALID);
    }
    choices.set(choice.id, choice);
  }
  for (const profile of input.incoming.profiles) {
    if (!choices.has(profile.id)) {
      choices.set(profile.id, { id: profile.id, action: "skip" });
    }
  }
  let next = input.existing.map((profile) => ({ ...profile }));
  const idMap = new Map<string, string>();
  const lines: string[] = [];
  for (const profile of input.incoming.profiles) {
    const choice = choices.get(profile.id) ?? { id: profile.id, action: "skip" as const };
    if (choice.action === "skip") {
      lines.push(`Skip ${profile.name}`);
      continue;
    }
    const index = next.findIndex((item) => item.id === profile.id);
    if (choice.action === "replace" || choice.action === "add") {
      if (choice.action === "replace" && index < 0) {
        return fail(IMPORT_CONFLICT);
      }
      if (choice.action === "add" && index >= 0) {
        return fail(IMPORT_CONFLICT);
      }
      if (index >= 0) {
        next[index] = profile;
        lines.push(`Replace ${profile.name}`);
      } else {
        next = [...next, profile];
        lines.push(`Import ${profile.name}`);
      }
      idMap.set(profile.id, profile.id);
      continue;
    }
    if (!choice.newId || !isProfileReferenceId(choice.newId) || isBuiltinProfileId(choice.newId)) {
      return fail(IMPORT_INVALID);
    }
    const name =
      choice.action === "rename"
        ? choice.name?.trim()
        : (choice.name ?? suggestProfileCopyName(next, profile.name) ?? undefined);
    if (!name) {
      return fail("The copied name is too long.");
    }
    next = [...next, { ...profile, id: choice.newId, name }];
    idMap.set(profile.id, choice.newId);
    lines.push(choice.action === "rename" ? `Rename ${profile.name}` : `Import ${profile.name} as a copy`);
  }
  const validated = validateProfileList(next);
  if (!validated.ok) {
    return fail(IMPORT_CONFLICT);
  }
  if (!acceptsProfileCount(input.existing.length, validated.profiles.length)) {
    return fail(PROFILE_LIMIT_MESSAGE);
  }
  let meta = clearInvalidDefaults(input.existingMeta, validated.profiles);
  let visibility: VisibilityPreferences | null = null;
  if (input.applyMetadata && input.incoming.metadata) {
    const transfer = input.incoming.metadata;
    const resolve = (id: string): string | null => {
      if (isBuiltinProfileId(id) && builtinProfiles().some((profile) => profile.id === id)) {
        return id;
      }
      return idMap.get(id) ?? null;
    };
    for (const id of transfer.favorites) {
      const mapped = resolve(id);
      if (mapped) {
        meta = { ...meta, favorites: addUnique(meta.favorites, mapped) };
      }
    }
    for (const id of transfer.pinned) {
      const mapped = resolve(id);
      if (mapped) {
        meta = { ...meta, pinned: addUnique(meta.pinned, mapped) };
      }
    }
    for (const mode of MODES) {
      const id = transfer.defaults[mode];
      if (id === null) {
        meta = { ...meta, defaults: { ...meta.defaults, [mode]: null } };
        continue;
      }
      const mapped = resolve(id);
      const type = mapped ? profileMode([...builtinProfiles(), ...validated.profiles], mapped) : null;
      if (mapped && type === mode) {
        meta = { ...meta, defaults: { ...meta.defaults, [mode]: mapped } };
        lines.push(`Set the ${mode} default`);
      }
    }
    if (transfer.favorites.length > 0 || transfer.pinned.length > 0) {
      lines.push("Update favorites and pins");
    }
    if (transfer.visibility) {
      visibility = transfer.visibility;
      lines.push("Replace visibility preferences");
    }
    meta = clearInvalidDefaults(meta, validated.profiles);
  }
  const metaChanged = !sameMeta(meta, input.existingMeta);
  return {
    ok: true,
    plan: {
      profiles: validated.profiles,
      meta: metaChanged ? meta : null,
      visibility,
      lines,
    },
  };
}

export async function commitImportPlan(options: {
  saveProfiles: () => Promise<{ ok: boolean; message?: string }>;
  saveMetadata: (() => Promise<{ ok: boolean }>) | null;
}): Promise<{ ok: true } | { ok: false; phase: "profiles" | "partial"; message: string }> {
  const profiles = await options.saveProfiles();
  if (!profiles.ok) {
    return { ok: false, phase: "profiles", message: profiles.message ?? "Could not save the profiles." };
  }
  if (!options.saveMetadata) {
    return { ok: true };
  }
  const metadata = await options.saveMetadata();
  if (!metadata.ok) {
    return { ok: false, phase: "partial", message: PARTIAL_IMPORT_MESSAGE };
  }
  return { ok: true };
}
