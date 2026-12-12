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
  /**
   * Hides and refuses actions that change Stripe data (refunds, cancellations, creating coupons and links) for this
   * profile. Defaults to on when a restricted key is entered, but it is the user's choice: restricted keys can have
   * write permissions too. Absent on profiles saved before this field existed (= not read-only).
   */
  readOnly?: boolean;
  /**
   * Environment to switch to when this profile becomes active, if the profile has a key for it. Absent means
   * "keep the environment last used".
   */
  defaultEnvironment?: Environment;
};

export type PreferenceKeyFingerprints = {
  test?: string;
  live?: string;
};

export type ProfileContextValue = {
  /**
   * True inside a view opened with `useScopedPush`: it is pinned to the account and environment it was opened from,
   * so switching from it returns to the root view.
   */
  isPinned?: boolean;
  activeProfile: StripeProfile | null;
  activeEnvironment: Environment;
  profiles: StripeProfile[];
  /** The active profile is marked read-only: hide actions that change Stripe data and refuse them if reached. */
  isReadOnly: boolean;
  /**
   * Switches the active profile, and with it the environment: `environment` if given, else the profile's default
   * environment or the current one (see `resolveEnvironmentForProfile`). Both are one change: if saving fails, both
   * roll back. Never rejects: storage failures are shown as a failure toast and resolve to `false` (memory is rolled
   * back to what storage holds). Resolves to `true` when the switch was saved or nothing had to change (the profile
   * is already active; `environment` is then ignored, use `setActiveEnvironment`).
   */
  setActiveProfile: (profileId: string, environment?: Environment) => Promise<boolean>;
  /**
   * Switches the active environment. Never rejects: storage failures are shown as a failure toast and resolve to
   * `false`. Resolves to `true` when the switch was saved.
   */
  setActiveEnvironment: (env: Environment) => Promise<boolean>;
  /** Adds a profile and persists the list. Rejects if the profiles could not be saved. */
  addProfile: (profile: Omit<StripeProfile, "id">) => Promise<void>;
  /** Updates a profile and persists the list. Rejects if the profiles could not be saved. */
  updateProfile: (id: string, profile: Partial<Omit<StripeProfile, "id">>) => Promise<void>;
  /** Deletes a profile (never the last one) and persists the list. Rejects if the profiles could not be saved. */
  deleteProfile: (id: string) => Promise<void>;
};
