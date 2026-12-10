export type Environment = "test" | "live";

export type StripeProfile = {
  id: string;
  name: string;
  testApiKey?: string;
  liveApiKey?: string;
  accountId?: string;
  color?: string;
  isDefault?: boolean;
  /**
   * Default profile only: fingerprints (see `getKeyFingerprint`, never the raw key) of the keys last synced from
   * the extension Preferences. A stored key whose fingerprint matches came from Preferences and is removed when the
   * preference is cleared; any other stored key was entered in Manage Profiles and is kept. Absent on profiles
   * saved by versions before this field existed, whose default keys always came from Preferences.
   */
  preferenceKeyFingerprints?: PreferenceKeyFingerprints;
};

export type PreferenceKeyFingerprints = {
  test?: string;
  live?: string;
};

export type ProfileContextValue = {
  activeProfile: StripeProfile | null;
  activeEnvironment: Environment;
  profiles: StripeProfile[];
  /** Switches the active profile. Never rejects: storage failures are shown as a failure toast. */
  setActiveProfile: (profileId: string) => Promise<void>;
  /** Switches the active environment. Never rejects: storage failures are shown as a failure toast. */
  setActiveEnvironment: (env: Environment) => Promise<void>;
  /** Adds a profile and persists the list. Rejects if the profiles could not be saved. */
  addProfile: (profile: Omit<StripeProfile, "id">) => Promise<void>;
  /** Updates a profile and persists the list. Rejects if the profiles could not be saved. */
  updateProfile: (id: string, profile: Partial<Omit<StripeProfile, "id">>) => Promise<void>;
  /** Deletes a profile (never the last one) and persists the list. Rejects if the profiles could not be saved. */
  deleteProfile: (id: string) => Promise<void>;
};
