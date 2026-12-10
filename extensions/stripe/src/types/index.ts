export type Environment = "test" | "live";

export type StripeProfile = {
  id: string;
  name: string;
  testApiKey?: string;
  liveApiKey?: string;
  accountId?: string;
  color?: string;
  isDefault?: boolean;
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
