import { LocalStorage, getPreferenceValues } from "@raycast/api";
import type { StripeProfile, Environment } from "@src/types";
import {
  isEnvironment,
  mergeProfilesWithPreferences,
  parseStoredProfilesResult,
  profilesEqual,
  type StoredProfilesResult,
  resolveActiveEnvironment,
  resolveActiveProfileId,
  type PreferenceKeys,
} from "@src/lib/profiles";

const STORAGE_KEY = "stripe-profiles";
const BACKUP_KEY_PREFIX = "stripe-profiles-backup-";
const ACTIVE_PROFILE_KEY = "stripe-active-profile-id";
const ACTIVE_ENVIRONMENT_KEY = "stripe-active-environment";

export type ActiveProfileConfig = {
  profiles: StripeProfile[];
  activeProfile: StripeProfile | null;
  activeProfileId: string | null;
  activeEnvironment: Environment;
};

/** Thrown when the stored profiles cannot be read. The stored value is left untouched. */
export class CorruptProfilesError extends Error {
  constructor() {
    super("Your saved Stripe accounts could not be read. They have not been changed.");
    this.name = "CorruptProfilesError";
  }
}

type StoredProfilesRead = StoredProfilesResult & { raw: string | undefined };

const readStoredProfiles = async (): Promise<StoredProfilesRead> => {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  return { ...parseStoredProfilesResult(raw), raw };
};

/** Copies a raw stored value to a separate, timestamped key before it is rewritten or reset. */
const backupRawProfiles = async (raw: string): Promise<void> => {
  await LocalStorage.setItem(`${BACKUP_KEY_PREFIX}${Date.now()}`, raw);
};

/**
 * Reads the stored profiles. Invalid entries are dropped; a stored value that cannot be read at all throws
 * {@link CorruptProfilesError} instead of looking like "no profiles".
 */
export const getStoredProfiles = async (): Promise<StripeProfile[]> => {
  const { profiles, corrupt } = await readStoredProfiles();
  if (corrupt) throw new CorruptProfilesError();
  return profiles;
};

/**
 * Backs up the unreadable stored profiles under a `stripe-profiles-backup-<timestamp>` key and removes them, so the
 * next initialisation starts from the extension preferences. Only call after the user confirmed.
 */
export const resetCorruptProfiles = async (): Promise<void> => {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (raw) await backupRawProfiles(raw);
  await LocalStorage.removeItem(STORAGE_KEY);
};

export const saveProfiles = async (profiles: StripeProfile[]): Promise<void> => {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
};

export const getActiveProfileId = async (): Promise<string | null> => {
  return (await LocalStorage.getItem<string>(ACTIVE_PROFILE_KEY)) || null;
};

export const saveActiveProfileId = async (profileId: string): Promise<void> => {
  await LocalStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
};

const getStoredEnvironment = async (): Promise<Environment | undefined> => {
  const env = await LocalStorage.getItem<string>(ACTIVE_ENVIRONMENT_KEY);
  return isEnvironment(env) ? env : undefined;
};

export const saveActiveEnvironment = async (environment: Environment): Promise<void> => {
  await LocalStorage.setItem(ACTIVE_ENVIRONMENT_KEY, environment);
};

export const generateProfileId = (): string => {
  return `profile-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
};

const getPreferenceKeys = (): PreferenceKeys => {
  const { stripeTestApiKey, stripeLiveApiKey } = getPreferenceValues<Preferences>();
  return { testApiKey: stripeTestApiKey, liveApiKey: stripeLiveApiKey };
};

/**
 * Loads profiles on launch: syncs the default profile's API keys from the extension preferences (see
 * {@link mergeProfilesWithPreferences}), repairs a dangling active profile id and settles the environment.
 * Writes to storage only when something changed. Unreadable storage throws {@link CorruptProfilesError} and is never
 * overwritten; if some entries were dropped as invalid, the raw value is backed up before it is rewritten.
 */
export const initializeProfiles = async (): Promise<ActiveProfileConfig> => {
  const { profiles: stored, corrupt, dropped, raw } = await readStoredProfiles();
  if (corrupt) throw new CorruptProfilesError();

  const profiles = mergeProfilesWithPreferences(stored, getPreferenceKeys());
  if (dropped > 0 || !profilesEqual(stored, profiles)) {
    if (dropped > 0 && raw) await backupRawProfiles(raw);
    await saveProfiles(profiles);
  }

  const storedActiveId = await getActiveProfileId();
  const activeProfileId = resolveActiveProfileId(profiles, storedActiveId);
  if (activeProfileId && activeProfileId !== storedActiveId) {
    await saveActiveProfileId(activeProfileId);
  }
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const storedEnvironment = await getStoredEnvironment();
  const activeEnvironment = resolveActiveEnvironment(storedEnvironment, activeProfile);
  if (!storedEnvironment && (activeProfile?.testApiKey || activeProfile?.liveApiKey)) {
    // Persist the derived default once the profile has a key, so it does not flip later when a Live key is added.
    await saveActiveEnvironment(activeEnvironment);
  }

  return { profiles, activeProfile, activeProfileId, activeEnvironment };
};

export const validateProfile = (profile: StripeProfile, environment: Environment): boolean => {
  return environment === "test" ? !!profile.testApiKey : !!profile.liveApiKey;
};

/**
 * Get the current active profile configuration without writing to storage, for no-view commands.
 *
 * - Reads the stored profiles (invalid entries are dropped; unreadable storage throws {@link CorruptProfilesError})
 * - Applies the extension preferences in memory, as {@link initializeProfiles} does, so a fresh install with keys only
 *   in Preferences works and a rotated preference key is used right away
 * - Falls back like {@link resolveActiveProfileId} when the stored active id no longer exists
 * - Resolves the environment (stored value, else Test for a Test-only profile, else Live)
 */
export const getActiveProfileConfig = async (): Promise<ActiveProfileConfig> => {
  const profiles = mergeProfilesWithPreferences(await getStoredProfiles(), getPreferenceKeys());
  const activeProfileId = resolveActiveProfileId(profiles, await getActiveProfileId());
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;
  const activeEnvironment = resolveActiveEnvironment(await getStoredEnvironment(), activeProfile);

  return { profiles, activeProfile, activeProfileId, activeEnvironment };
};
