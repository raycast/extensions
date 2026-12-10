import type { StripeProfile } from "@src/types";
import { resolveActiveProfileId } from "@src/lib/profiles";

/**
 * Pure state transitions for the profile list and the active profile id, so the provider can apply the profiles and
 * the active id in one step (no render where the active profile is missing). No Raycast imports.
 */

export type ProfileState = {
  profiles: StripeProfile[];
  activeProfileId: string | null;
};

/** Appends a profile. It becomes active when there was no active profile. */
export const addProfileToState = (state: ProfileState, profile: StripeProfile): ProfileState => {
  const profiles = [...state.profiles, profile];
  const activeProfileId =
    state.activeProfileId && profiles.some((p) => p.id === state.activeProfileId) ? state.activeProfileId : profile.id;
  return { profiles, activeProfileId };
};

/**
 * Applies `updates` to the profile with `id`. The id itself cannot change. A field set to `undefined` is removed
 * (e.g. `{ testApiKey: undefined }` removes the Test key), so the stored object stays clean.
 */
export const updateProfileInState = (
  state: ProfileState,
  id: string,
  updates: Partial<Omit<StripeProfile, "id">>,
): ProfileState => ({
  ...state,
  profiles: state.profiles.map((p) => (p.id === id ? withoutUndefined({ ...p, ...updates, id }) : p)),
});

const withoutUndefined = (profile: StripeProfile): StripeProfile =>
  Object.fromEntries(Object.entries(profile).filter(([, value]) => value !== undefined)) as StripeProfile;

/** The update that removes every API key from a profile (other settings, such as the account id, are kept). */
export const REMOVE_ALL_KEYS_UPDATE = {
  testApiKey: undefined,
  liveApiKey: undefined,
} as const satisfies Partial<StripeProfile>;

/**
 * Removes the profile with `id` and resolves the next active profile (see {@link resolveActiveProfileId}).
 * Returns `null` when nothing changes: the last profile is never deleted, and an unknown id is ignored.
 */
export const deleteProfileFromState = (state: ProfileState, id: string): ProfileState | null => {
  if (state.profiles.length <= 1 || !state.profiles.some((p) => p.id === id)) return null;
  const profiles = state.profiles.filter((p) => p.id !== id);
  return { profiles, activeProfileId: resolveActiveProfileId(profiles, state.activeProfileId) };
};
