import type { Environment, StripeProfile } from "@src/types";
import { hasAnyApiKey, resolveActiveProfileId } from "@src/lib/profiles";

/**
 * Pure state transitions for the profile list and the active profile id, so the provider can apply the profiles and
 * the active id in one step (no render where the active profile is missing). No Raycast imports.
 */

export type ProfileState = {
  profiles: StripeProfile[];
  activeProfileId: string | null;
};

/**
 * Appends a profile. It becomes active when there was no active profile, or when the active profile has no API key
 * at all (such as the key-less default profile on first run), so the first account added is the one in use.
 */
export const addProfileToState = (state: ProfileState, profile: StripeProfile): ProfileState => {
  const profiles = [...state.profiles, profile];
  const current = state.activeProfileId ? state.profiles.find((p) => p.id === state.activeProfileId) : undefined;
  const activeProfileId = current && hasAnyApiKey(current) ? current.id : profile.id;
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

// ------------------------------------------------------------------ persistence

/** The scope the provider keeps in memory and in storage: profiles, active profile id and environment. */
export type PersistedScope = ProfileState & { environment: Environment };

/** One LocalStorage write of a commit. */
export type PersistStep = "profiles" | "activeProfileId" | "environment";

/**
 * The storage writes a change from `previous` to `next` needs, in an order where storage stays consistent if a write
 * fails part way: the active profile id never points at a profile that storage doesn't hold yet, and the environment
 * is written right after the active id it was chosen for.
 *
 * - The new active profile already exists (switching, deleting the active profile): active id and environment first,
 *   then the profiles.
 * - The new active profile is new (adding the first usable profile): the profiles first, then the active id and
 *   environment.
 */
export const planPersistSteps = (previous: PersistedScope, next: PersistedScope): PersistStep[] => {
  const profiles: PersistStep[] = next.profiles !== previous.profiles ? ["profiles"] : [];
  const active: PersistStep[] = [];
  if (next.activeProfileId && next.activeProfileId !== previous.activeProfileId) active.push("activeProfileId");
  if (next.environment !== previous.environment) active.push("environment");
  const activeExistsInStorage =
    !next.activeProfileId || previous.profiles.some((profile) => profile.id === next.activeProfileId);
  return activeExistsInStorage ? [...active, ...profiles] : [...profiles, ...active];
};

/** What storage holds after `step` of the change to `next` was written on top of `stored`. */
export const applyPersistStep = (stored: PersistedScope, next: PersistedScope, step: PersistStep): PersistedScope => {
  switch (step) {
    case "profiles":
      return { ...stored, profiles: next.profiles };
    case "activeProfileId":
      return { ...stored, activeProfileId: next.activeProfileId };
    case "environment":
      return { ...stored, environment: next.environment };
  }
};
