import type { Environment, StripeProfile } from "@src/types";

/**
 * Pure profile logic: parsing stored profiles, syncing the default profile with the extension preferences,
 * and resolving the active profile and environment. No Raycast imports so it can be unit tested.
 */

export const DEFAULT_PROFILE_ID = "default";
export const DEFAULT_PROFILE_NAME = "Default Account";
export const DEFAULT_PROFILE_COLOR = "#635BFF";

/** API keys from the extension preferences (the legacy single-account setup). */
export type PreferenceKeys = {
  testApiKey?: string;
  liveApiKey?: string;
};

export const isEnvironment = (value: unknown): value is Environment => value === "test" || value === "live";

const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

/** Normalises an API key: trims whitespace and turns empty strings into `undefined`. */
export const normalizeApiKey = (value: unknown): string | undefined => optionalString(value);

/**
 * Validates one stored profile entry. Returns `null` for anything that is not a usable profile
 * (missing id or name, wrong types). Unknown fields are dropped.
 */
export const parseProfile = (value: unknown): StripeProfile | null => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;

  const id = optionalString(record.id);
  const name = optionalString(record.name);
  if (!id || !name) return null;

  const profile: StripeProfile = { id, name };
  const testApiKey = normalizeApiKey(record.testApiKey);
  const liveApiKey = normalizeApiKey(record.liveApiKey);
  const accountId = optionalString(record.accountId);
  const color = optionalString(record.color);
  if (testApiKey) profile.testApiKey = testApiKey;
  if (liveApiKey) profile.liveApiKey = liveApiKey;
  if (accountId) profile.accountId = accountId;
  if (color) profile.color = color;
  if (record.isDefault === true) profile.isDefault = true;
  return profile;
};

/**
 * Parses the JSON stored under the profiles key. Invalid JSON or a non-array yields `[]`; invalid entries and
 * duplicate ids are dropped instead of crashing the command.
 */
export const parseStoredProfiles = (raw: string | undefined | null): StripeProfile[] => {
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const seen = new Set<string>();
  const profiles: StripeProfile[] = [];
  for (const entry of parsed) {
    const profile = parseProfile(entry);
    if (!profile || seen.has(profile.id)) continue;
    seen.add(profile.id);
    profiles.push(profile);
  }
  return profiles;
};

export const isDefaultProfile = (profile: StripeProfile): boolean =>
  profile.id === DEFAULT_PROFILE_ID || profile.isDefault === true;

export const createDefaultProfile = (keys: PreferenceKeys): StripeProfile => {
  const profile: StripeProfile = {
    id: DEFAULT_PROFILE_ID,
    name: DEFAULT_PROFILE_NAME,
    isDefault: true,
    color: DEFAULT_PROFILE_COLOR,
  };
  const testApiKey = normalizeApiKey(keys.testApiKey);
  const liveApiKey = normalizeApiKey(keys.liveApiKey);
  if (testApiKey) profile.testApiKey = testApiKey;
  if (liveApiKey) profile.liveApiKey = liveApiKey;
  return profile;
};

/**
 * Merges the stored profiles with the API keys from the extension preferences.
 *
 * - Nothing stored (first launch, or the legacy single-key setup): returns a single default profile built from the
 *   preference keys.
 * - A default profile is stored: only its API keys are synced, and only for keys that are set in the preferences.
 *   Its name, colour and account id (which the user may have edited) are kept, and a key the user entered in
 *   Manage Profiles is not wiped when the matching preference is empty.
 * - No default profile is stored (the user deleted it): the stored profiles are returned unchanged.
 *
 * Never mutates its input.
 */
export const mergeProfilesWithPreferences = (stored: StripeProfile[], keys: PreferenceKeys): StripeProfile[] => {
  if (stored.length === 0) return [createDefaultProfile(keys)];

  const defaultIndex = stored.findIndex(isDefaultProfile);
  if (defaultIndex < 0) return [...stored];

  const testApiKey = normalizeApiKey(keys.testApiKey);
  const liveApiKey = normalizeApiKey(keys.liveApiKey);

  return stored.map((profile, index) => {
    if (index !== defaultIndex) return profile;
    const merged: StripeProfile = { ...profile };
    if (testApiKey) merged.testApiKey = testApiKey;
    if (liveApiKey) merged.liveApiKey = liveApiKey;
    return merged;
  });
};

/** Returns the stored active profile id if it still exists, otherwise the first profile's id (or `null`). */
export const resolveActiveProfileId = (
  profiles: StripeProfile[],
  storedId: string | null | undefined,
): string | null => {
  if (storedId && profiles.some((p) => p.id === storedId)) return storedId;
  return profiles[0]?.id ?? null;
};

/**
 * Resolves the active environment.
 *
 * A stored value always wins, so existing users keep what they chose. With nothing stored, it defaults to Test when
 * the active profile only has a Test key, and to Live otherwise (the historical default).
 */
export const resolveActiveEnvironment = (
  stored: unknown,
  activeProfile: Pick<StripeProfile, "testApiKey" | "liveApiKey"> | null | undefined,
): Environment => {
  if (isEnvironment(stored)) return stored;
  const hasTest = !!normalizeApiKey(activeProfile?.testApiKey);
  const hasLive = !!normalizeApiKey(activeProfile?.liveApiKey);
  return hasTest && !hasLive ? "test" : "live";
};

/**
 * Masks an API key for display, keeping the type prefix and the last four characters, e.g. `sk_live_…abcd`.
 * Never use the unmasked key in UI, logs or toasts.
 */
export const maskApiKey = (key: string | undefined | null): string => {
  const value = normalizeApiKey(key);
  if (!value) return "";
  const prefixMatch = /^([a-z]{2,4}_(?:test|live)_)/.exec(value) ?? /^([a-z]{2,4}_)/.exec(value);
  const prefix = prefixMatch?.[1] ?? "";
  const rest = value.slice(prefix.length);
  if (rest.length <= 4) return `${prefix}…`;
  return `${prefix}…${rest.slice(-4)}`;
};

export const profilesEqual = (a: StripeProfile[], b: StripeProfile[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
