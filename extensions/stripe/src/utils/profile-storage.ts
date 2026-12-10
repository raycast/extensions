import { LocalStorage, getPreferenceValues } from "@raycast/api";
import type { StripeProfile, Environment } from "@src/types";
import {
  isEnvironment,
  mergeProfilesWithPreferences,
  parseStoredProfiles,
  profilesEqual,
  resolveActiveEnvironment,
  resolveActiveProfileId,
  type PreferenceKeys,
} from "@src/lib/profiles";

const STORAGE_KEY = "stripe-profiles";
const ACTIVE_PROFILE_KEY = "stripe-active-profile-id";
const ACTIVE_ENVIRONMENT_KEY = "stripe-active-environment";

export type ActiveProfileConfig = {
  profiles: StripeProfile[];
  activeProfile: StripeProfile | null;
  activeProfileId: string | null;
  activeEnvironment: Environment;
};

/** Reads the stored profiles. Corrupt storage or invalid entries are dropped rather than throwing. */
export const getStoredProfiles = async (): Promise<StripeProfile[]> => {
  const stored = await LocalStorage.getItem<string>(STORAGE_KEY);
  return parseStoredProfiles(stored);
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
 * Writes to storage only when something changed.
 */
export const initializeProfiles = async (): Promise<ActiveProfileConfig> => {
  const stored = await getStoredProfiles();
  const profiles = mergeProfilesWithPreferences(stored, getPreferenceKeys());
  if (!profilesEqual(stored, profiles)) {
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
 * Get the current active profile configuration without writing to storage.
 *
 * - Fetches all profiles from storage (invalid entries are dropped)
 * - Falls back to the first profile when the stored active id no longer exists
 * - Resolves the environment (stored value, else Test for a Test-only profile, else Live)
 */
export const getActiveProfileConfig = async (): Promise<ActiveProfileConfig> => {
  const profiles = await getStoredProfiles();
  const activeProfileId = resolveActiveProfileId(profiles, await getActiveProfileId());
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;
  const activeEnvironment = resolveActiveEnvironment(await getStoredEnvironment(), activeProfile);

  return { profiles, activeProfile, activeProfileId, activeEnvironment };
};
