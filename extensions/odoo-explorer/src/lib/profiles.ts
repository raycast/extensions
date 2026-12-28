import { KeyValueStore } from "./storage";
import { Profile, ProfileInput } from "./types";
import { validateSecureBaseUrl } from "./url";

export const PROFILES_KEY = "odoo.profiles.v1";
export const ACTIVE_PROFILE_KEY = "odoo.activeProfileId.v1";

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof ProfileInput, string>>;
  normalizedUrl?: string;
}

export function validateProfileInput(
  input: ProfileInput,
  options: { allowInsecureLoopback?: boolean } = {},
): ValidationResult {
  const errors: Partial<Record<keyof ProfileInput, string>> = {};
  if (!input.name?.trim()) {
    errors.name = "Profile name is required";
  }
  let normalizedUrl: string | undefined;
  try {
    normalizedUrl = validateSecureBaseUrl(input.url ?? "", options);
  } catch (error) {
    errors.url = error instanceof Error ? error.message : "Invalid Odoo URL";
  }
  if (!input.database?.trim()) {
    errors.database = "Database name is required";
  }
  if (!input.login?.trim()) {
    errors.login = "User login is required";
  }
  if (!input.apiKey?.trim()) {
    errors.apiKey = "API key is required";
  }
  return {
    valid: Object.keys(errors).length === 0,
    errors,
    normalizedUrl,
  };
}

export function findDuplicateName(profiles: Profile[], name: string, excludeId?: string): Profile | undefined {
  const normalized = name.trim().toLowerCase();
  return profiles.find((profile) => profile.id !== excludeId && profile.name.trim().toLowerCase() === normalized);
}

function parseProfiles(raw: string | undefined): Profile[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is Profile => {
      if (typeof item !== "object" || item === null) {
        return false;
      }
      const profile = item as Partial<Profile>;
      return (
        typeof profile.id === "string" &&
        typeof profile.name === "string" &&
        typeof profile.url === "string" &&
        typeof profile.database === "string" &&
        typeof profile.login === "string" &&
        typeof profile.apiKey === "string"
      );
    });
  } catch {
    return [];
  }
}

export async function listProfiles(store: KeyValueStore): Promise<Profile[]> {
  return parseProfiles(await store.getItem(PROFILES_KEY));
}

export async function getProfileById(store: KeyValueStore, id: string): Promise<Profile | null> {
  const profiles = await listProfiles(store);
  return profiles.find((profile) => profile.id === id) ?? null;
}

export async function getActiveProfile(store: KeyValueStore): Promise<Profile | null> {
  const profiles = await listProfiles(store);
  if (profiles.length === 0) {
    return null;
  }
  const activeId = await store.getItem(ACTIVE_PROFILE_KEY);
  return profiles.find((profile) => profile.id === activeId) ?? profiles[0];
}

export async function setActiveProfile(store: KeyValueStore, id: string): Promise<void> {
  const profiles = await listProfiles(store);
  if (!profiles.some((profile) => profile.id === id)) {
    throw new Error("Profile not found");
  }
  await store.setItem(ACTIVE_PROFILE_KEY, id);
}

export async function saveProfile(
  store: KeyValueStore,
  input: ProfileInput,
  existingId?: string,
  options: { allowInsecureLoopback?: boolean } = {},
): Promise<Profile> {
  const validation = validateProfileInput(input, options);
  if (!validation.valid || !validation.normalizedUrl) {
    const firstError = Object.values(validation.errors)[0] ?? "Invalid profile";
    throw new Error(firstError);
  }

  const profiles = await listProfiles(store);
  const duplicate = findDuplicateName(profiles, input.name, existingId);
  if (duplicate) {
    throw new Error(`A profile named "${duplicate.name}" already exists`);
  }

  const cleaned: ProfileInput = {
    name: input.name.trim(),
    url: validation.normalizedUrl,
    database: input.database.trim(),
    login: input.login.trim(),
    apiKey: input.apiKey.trim(),
  };

  const existingIndex = existingId ? profiles.findIndex((profile) => profile.id === existingId) : -1;
  let saved: Profile;
  if (existingIndex >= 0) {
    saved = {
      ...profiles[existingIndex],
      ...cleaned,
    };
    profiles[existingIndex] = saved;
  } else {
    saved = {
      id: crypto.randomUUID(),
      ...cleaned,
      createdAt: new Date().toISOString(),
    };
    profiles.push(saved);
  }

  await store.setItem(PROFILES_KEY, JSON.stringify(profiles));
  const activeId = await store.getItem(ACTIVE_PROFILE_KEY);
  if (!activeId || !profiles.some((profile) => profile.id === activeId)) {
    await store.setItem(ACTIVE_PROFILE_KEY, saved.id);
  }
  return saved;
}

export async function deleteProfile(store: KeyValueStore, id: string): Promise<void> {
  const profiles = await listProfiles(store);
  const remaining = profiles.filter((profile) => profile.id !== id);
  await store.setItem(PROFILES_KEY, JSON.stringify(remaining));
  const activeId = await store.getItem(ACTIVE_PROFILE_KEY);
  if (activeId === id) {
    if (remaining.length > 0) {
      await store.setItem(ACTIVE_PROFILE_KEY, remaining[0].id);
    } else {
      await store.removeItem(ACTIVE_PROFILE_KEY);
    }
  }
}

export function profileToInput(profile: Profile): ProfileInput {
  return {
    name: profile.name,
    url: profile.url,
    database: profile.database,
    login: profile.login,
    apiKey: profile.apiKey,
  };
}
