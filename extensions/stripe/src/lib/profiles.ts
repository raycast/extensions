import type { Environment, PreferenceKeyFingerprints, StripeProfile } from "@src/types";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";

/**
 * Pure profile logic: parsing stored profiles, syncing the default profile with the extension preferences,
 * and resolving the active profile and environment. No Raycast imports.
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

/** Normalizes an API key: trims whitespace and turns empty strings into `undefined`. */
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
  // Keep an explicit `false` too: it records "allow writes" for a restricted key, which the form would otherwise
  // re-suggest as read-only. Absent (profiles saved before the setting existed) stays `undefined`.
  if (typeof record.readOnly === "boolean") profile.readOnly = record.readOnly;
  if (isEnvironment(record.defaultEnvironment)) profile.defaultEnvironment = record.defaultEnvironment;
  const fingerprints = parseFingerprints(record.preferenceKeyFingerprints);
  if (fingerprints) profile.preferenceKeyFingerprints = fingerprints;
  return profile;
};

/** Keeps an empty object: it marks a profile saved by a version that tracks where the default keys came from. */
const parseFingerprints = (value: unknown): PreferenceKeyFingerprints | undefined => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const fingerprints: PreferenceKeyFingerprints = {};
  const test = optionalString(record.test);
  const live = optionalString(record.live);
  if (test) fingerprints.test = test;
  if (live) fingerprints.live = live;
  return fingerprints;
};

export type StoredProfilesResult = {
  profiles: StripeProfile[];
  /**
   * The stored value is not empty but holds no usable profile: unparseable JSON, not an array, or a non-empty array
   * without a single valid entry. Callers must not overwrite it, or every saved profile is lost.
   */
  corrupt: boolean;
  /** Number of stored entries dropped as invalid or duplicate. */
  dropped: number;
};

/**
 * Parses the JSON stored under the profiles key. Invalid entries and duplicate ids are dropped instead of crashing
 * the command; see {@link StoredProfilesResult.corrupt} for values that cannot be parsed at all.
 */
export const parseStoredProfilesResult = (raw: string | undefined | null): StoredProfilesResult => {
  if (!raw || !raw.trim()) return { profiles: [], corrupt: false, dropped: 0 };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { profiles: [], corrupt: true, dropped: 0 };
  }
  if (!Array.isArray(parsed)) return { profiles: [], corrupt: true, dropped: 0 };

  const seen = new Set<string>();
  const profiles: StripeProfile[] = [];
  for (const entry of parsed) {
    const profile = parseProfile(entry);
    if (!profile || seen.has(profile.id)) continue;
    seen.add(profile.id);
    profiles.push(profile);
  }
  return { profiles, corrupt: parsed.length > 0 && profiles.length === 0, dropped: parsed.length - profiles.length };
};

export const isDefaultProfile = (profile: StripeProfile): boolean =>
  profile.id === DEFAULT_PROFILE_ID || profile.isDefault === true;

export const hasAnyApiKey = (profile: Pick<StripeProfile, "testApiKey" | "liveApiKey"> | null | undefined): boolean =>
  !!normalizeApiKey(profile?.testApiKey) || !!normalizeApiKey(profile?.liveApiKey);

const KEY_FIELDS = [
  { field: "testApiKey", marker: "test" },
  { field: "liveApiKey", marker: "live" },
] as const;

export const createDefaultProfile = (keys: PreferenceKeys): StripeProfile =>
  syncDefaultProfile(
    { id: DEFAULT_PROFILE_ID, name: DEFAULT_PROFILE_NAME, isDefault: true, color: DEFAULT_PROFILE_COLOR },
    keys,
  );

/**
 * Syncs one default profile's API keys with the preferences, per key:
 *
 * - Preference set: it wins and is recorded (by fingerprint) as coming from Preferences.
 * - Preference empty, stored key last synced from Preferences: the key is removed, so clearing a rotated or leaked
 *   key in Preferences really stops it being used and drops it from storage.
 * - Preference empty, stored key entered in Manage Profiles: it is kept.
 *
 * A profile without {@link StripeProfile.preferenceKeyFingerprints} was saved by an older version, which copied the
 * preference keys onto the default profile on every launch, so its keys are treated as coming from Preferences.
 */
const syncDefaultProfile = (profile: StripeProfile, keys: PreferenceKeys): StripeProfile => {
  const preferences = { testApiKey: normalizeApiKey(keys.testApiKey), liveApiKey: normalizeApiKey(keys.liveApiKey) };
  const previous = profile.preferenceKeyFingerprints;
  const merged: StripeProfile = { ...profile };
  const fingerprints: PreferenceKeyFingerprints = {};

  for (const { field, marker } of KEY_FIELDS) {
    const preference = preferences[field];
    const stored = normalizeApiKey(profile[field]);
    if (preference) {
      merged[field] = preference;
      fingerprints[marker] = getKeyFingerprint(preference);
    } else if (stored) {
      const fromPreferences = previous === undefined || previous[marker] === getKeyFingerprint(stored);
      if (fromPreferences) delete merged[field];
    }
  }

  merged.preferenceKeyFingerprints = fingerprints;
  return merged;
};

/**
 * Merges the stored profiles with the API keys from the extension preferences.
 *
 * - Nothing stored (first launch): returns a single default profile built from the preference keys.
 * - A default profile is stored: only its API keys are synced (see {@link syncDefaultProfile}). Its name, color and
 *   account id (which the user may have edited) are kept.
 * - No default profile is stored (the user deleted it): the stored profiles are returned unchanged.
 *
 * Never mutates its input.
 */
export const mergeProfilesWithPreferences = (stored: StripeProfile[], keys: PreferenceKeys): StripeProfile[] => {
  if (stored.length === 0) return [createDefaultProfile(keys)];

  const defaultIndex = stored.findIndex(isDefaultProfile);
  if (defaultIndex < 0) return [...stored];

  return stored.map((profile, index) => (index === defaultIndex ? syncDefaultProfile(profile, keys) : profile));
};

/**
 * Returns the stored active profile id if it still exists. Otherwise falls back to the first profile with an API key,
 * then to the first profile (or `null`), so a key-less default profile does not hide a configured one.
 */
export const resolveActiveProfileId = (
  profiles: StripeProfile[],
  storedId: string | null | undefined,
): string | null => {
  if (storedId && profiles.some((p) => p.id === storedId)) return storedId;
  return (profiles.find(hasAnyApiKey) ?? profiles[0])?.id ?? null;
};

type EnvironmentProfile = Pick<StripeProfile, "testApiKey" | "liveApiKey" | "defaultEnvironment">;

/** The profile's stored API key for `environment`, as stored (not normalized). */
export const getProfileKey = (
  profile: Pick<StripeProfile, "testApiKey" | "liveApiKey"> | null | undefined,
  environment: Environment,
): string | undefined => (environment === "test" ? profile?.testApiKey : profile?.liveApiKey);

/** Whether the profile has a (non-blank) key for `environment`. */
export const hasKeyFor = (profile: EnvironmentProfile | null | undefined, environment: Environment): boolean =>
  !!normalizeApiKey(getProfileKey(profile, environment));

/**
 * Resolves the active environment on launch.
 *
 * A stored value always wins, so existing users keep what they chose. With nothing stored, it uses the active
 * profile's {@link StripeProfile.defaultEnvironment} when the profile has that key, else Test when the profile only
 * has a Test key, and Live otherwise (the historical default).
 */
export const resolveActiveEnvironment = (
  stored: unknown,
  activeProfile: EnvironmentProfile | null | undefined,
): Environment => {
  if (isEnvironment(stored)) return stored;
  const preferred = activeProfile?.defaultEnvironment;
  if (preferred && hasKeyFor(activeProfile, preferred)) return preferred;
  return hasKeyFor(activeProfile, "test") && !hasKeyFor(activeProfile, "live") ? "test" : "live";
};

/**
 * The environment to use after switching to `profile`, given the environment in use now:
 *
 * 1. the profile's default environment, if it has one and a key for it;
 * 2. else the current environment. A profile without a key for it shows the missing-key state, which names the
 *    environment and offers to switch: the environment never flips from Test to Live (or back) on its own.
 *
 * The one exception is `fromKeylessProfile` (the profile active before had no key at all, e.g. the key-less default
 * profile on first run): there was no environment in real use, so a profile with a key for only the other
 * environment switches to it.
 */
export const resolveEnvironmentForProfile = (
  profile: EnvironmentProfile | null | undefined,
  current: Environment,
  { fromKeylessProfile = false }: { fromKeylessProfile?: boolean } = {},
): Environment => {
  const preferred = profile?.defaultEnvironment;
  if (preferred && hasKeyFor(profile, preferred)) return preferred;
  if (hasKeyFor(profile, current) || !fromKeylessProfile) return current;
  const other: Environment = current === "test" ? "live" : "test";
  return hasKeyFor(profile, other) ? other : current;
};

/** Below this length (after the prefix) a key is not real; showing its last four would reveal most of it. */
const MIN_MASKED_TAIL_LENGTH = 12;

/**
 * Masks an API key for display, keeping the type prefix and the last four characters, e.g. `sk_live_…abcd`.
 * The last four are only shown when at least 12 characters follow the prefix. Never use the unmasked key in UI,
 * logs or toasts.
 */
export const maskApiKey = (key: string | undefined | null): string => {
  const value = normalizeApiKey(key);
  if (!value) return "";
  const prefixMatch = /^([a-z]{2,4}_(?:test|live)_)/.exec(value) ?? /^([a-z]{2,4}_)/.exec(value);
  const prefix = prefixMatch?.[1] ?? "";
  const rest = value.slice(prefix.length);
  if (rest.length < MIN_MASKED_TAIL_LENGTH) return `${prefix}…`;
  return `${prefix}…${rest.slice(-4)}`;
};

export const profilesEqual = (a: StripeProfile[], b: StripeProfile[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b);
