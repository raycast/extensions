import type { Environment, StripeProfile } from "@src/types";
import { isEnvironment, normalizeApiKey } from "@src/lib/profiles";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";

/**
 * Which account and environment a widget reads, from its preferences and the extension's stored profiles.
 * No Raycast imports here, so this module is unit tested; `useWidgetTarget` feeds it from LocalStorage.
 */

/** The widget's `environment` preference: a fixed environment, or "follow" the one selected in the extension. */
export type WidgetEnvironmentPreference = Environment | "follow";

/**
 * The preferences target resolution reads. Widgets pass their generated `Preferences.Widgets.*` values, which satisfy
 * this shape (All Accounts has no `account`).
 */
export type WidgetTargetPreferences = { account?: string; environment?: string };

/** What the extension has stored: profiles (with preference keys merged in), the active profile and environment. */
export type StoredProfileState = {
  profiles: StripeProfile[];
  activeProfileId: string | null;
  activeEnvironment: Environment;
};

/** One account and environment a widget can read, with everything a card needs to say which one it is. */
export type WidgetTarget = {
  profileId: string;
  profileName: string;
  environment: Environment;
  /** The key for `environment`. Only ever passed to `createStripeClient`; never shown, logged or cached. */
  apiKey: string;
  /** `profileId:environment:keyFingerprint`: keys every cache, so one account's data never shows for another. */
  scope: string;
  /** "Acme GmbH · Live" / "Acme GmbH · Test", for sentences and tooltips. */
  label: string;
  /**
   * "Live · Acme GmbH" / "Test · Acme GmbH", for EmptyState and problem-state subtitles: a narrow card cuts the end,
   * and the environment must stay visible.
   */
  shortLabel: string;
  /** Stripe account id (`acct_...`) if the profile has one, for dashboard links. */
  accountId?: string;
};

export type WidgetTargetResult =
  | { kind: "ok"; target: WidgetTarget }
  | { kind: "no-profiles" }
  | { kind: "account-not-found"; accountName: string }
  | { kind: "ambiguous-name"; accountName: string; count: number }
  | { kind: "missing-key"; profileName: string; environment: Environment };

export const ENVIRONMENT_LABELS: Record<Environment, string> = { live: "Live", test: "Test" };

/** "Acme GmbH · Live". */
export const formatTargetLabel = (profileName: string, environment: Environment): string =>
  `${profileName} · ${ENVIRONMENT_LABELS[environment]}`;

/** "Live · Acme GmbH": environment first, for subtitles that may be cut. */
export const formatTargetShortLabel = (profileName: string, environment: Environment): string =>
  `${ENVIRONMENT_LABELS[environment]} · ${profileName}`;

/** The environment a widget uses: its own preference, or the extension's active one for "follow" (or anything else). */
export const resolveWidgetEnvironment = (preference: string | undefined, active: Environment): Environment =>
  isEnvironment(preference) ? preference : active;

/** Every profile named `name`, ignoring case and surrounding spaces. */
export const findProfilesByName = (profiles: readonly StripeProfile[], name: string): StripeProfile[] => {
  const wanted = name.trim().toLocaleLowerCase();
  return profiles.filter((profile) => profile.name.trim().toLocaleLowerCase() === wanted);
};

export const getProfileKey = (profile: StripeProfile, environment: Environment): string | undefined =>
  normalizeApiKey(environment === "test" ? profile.testApiKey : profile.liveApiKey);

export const buildScope = (profileId: string, environment: Environment, apiKey: string | undefined): string =>
  `${profileId}:${environment}:${getKeyFingerprint(apiKey)}`;

/** A target for `profile` in `environment`, or undefined when the profile has no key for it. */
export const toWidgetTarget = (profile: StripeProfile, environment: Environment): WidgetTarget | undefined => {
  const apiKey = getProfileKey(profile, environment);
  if (!apiKey) return undefined;
  return {
    profileId: profile.id,
    profileName: profile.name,
    environment,
    apiKey,
    scope: buildScope(profile.id, environment, apiKey),
    label: formatTargetLabel(profile.name, environment),
    shortLabel: formatTargetShortLabel(profile.name, environment),
    accountId: profile.accountId,
  };
};

/**
 * Resolves a single-account widget's target:
 *
 * - `account` set: the profile with that name (case-insensitive); none → `account-not-found`, never another account;
 *   several → `ambiguous-name`, never a guess.
 * - `account` empty: the active profile.
 * - Environment: the widget's `environment` preference, or the active environment for "follow".
 * - No key for that environment → `missing-key`.
 */
export const resolveWidgetTarget = (
  state: StoredProfileState,
  preferences: WidgetTargetPreferences,
): WidgetTargetResult => {
  if (state.profiles.length === 0) return { kind: "no-profiles" };
  const environment = resolveWidgetEnvironment(preferences.environment, state.activeEnvironment);
  const accountName = preferences.account?.trim() ?? "";

  let profile: StripeProfile | undefined;
  if (accountName) {
    const matches = findProfilesByName(state.profiles, accountName);
    if (matches.length === 0) return { kind: "account-not-found", accountName };
    if (matches.length > 1) return { kind: "ambiguous-name", accountName, count: matches.length };
    profile = matches[0];
  } else {
    profile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
  }

  const target = toWidgetTarget(profile, environment);
  if (!target) return { kind: "missing-key", profileName: profile.name, environment };
  return { kind: "ok", target };
};

/**
 * Targets of the All Accounts widget: every profile with a key for the environment (the preference, or the active
 * environment for "follow", applied to all accounts), in their stored order, plus how many profiles have no such key.
 */
export const resolveAllAccountTargets = (
  state: StoredProfileState,
  preferences: WidgetTargetPreferences,
): { environment: Environment; targets: WidgetTarget[]; withoutKey: number } => {
  const environment = resolveWidgetEnvironment(preferences.environment, state.activeEnvironment);
  const targets = state.profiles
    .map((profile) => toWidgetTarget(profile, environment))
    .filter((t): t is WidgetTarget => !!t);
  return { environment, targets, withoutKey: state.profiles.length - targets.length };
};

/**
 * Text for a card that can't load, keyed by why. Only names and environments: never a key or a raw error. Titles are
 * short and fixed (a small card fits about 18 characters a line); names the user typed go in the subtitle, first, so
 * a cut subtitle loses the advice rather than the name.
 */
export const describeTargetProblem = (
  result: Exclude<WidgetTargetResult, { kind: "ok" }>,
): { title: string; subtitle: string } => {
  switch (result.kind) {
    case "no-profiles":
      return { title: "No Stripe Account", subtitle: "Add one in Manage Stripe Accounts" };
    case "account-not-found":
      return { title: "Account Not Found", subtitle: `"${result.accountName}": check the widget's Account setting` };
    case "ambiguous-name":
      return {
        title: "Duplicate Name",
        subtitle: `${result.count} accounts named "${result.accountName}": rename one`,
      };
    case "missing-key":
      return {
        title: `No ${ENVIRONMENT_LABELS[result.environment]} Key`,
        subtitle: `${result.profileName}: add one in Manage Stripe Accounts`,
      };
  }
};

/** The stored profiles can't be parsed: the card asks the user to open the extension, which repairs them. */
export const CORRUPT_ACCOUNTS = { title: "Accounts Unreadable", subtitle: "Open Manage Stripe Accounts to repair" };

/** Reading the stored profiles failed for another reason. */
export const READ_ACCOUNTS_FAILED = { title: "Can't Read Accounts", subtitle: "Try again later" };

/** The stored profiles could not be read (see `CorruptProfilesError`): the card asks the user to open the extension. */
export type WidgetTargetState = WidgetTargetResult | { kind: "corrupt" };

/** True for `CorruptProfilesError` from `utils/profile-storage`, matched by name so this module has no Raycast import. */
export const isCorruptProfilesError = (error: unknown): boolean =>
  error instanceof Error && error.name === "CorruptProfilesError";

/**
 * Reads the stored profile state with `read` (e.g. `getActiveProfileConfig`, which never writes) and resolves the
 * widget's target. Unreadable storage becomes `{ kind: "corrupt" }`; other errors are rethrown.
 */
export const loadWidgetTarget = async (
  read: () => Promise<StoredProfileState>,
  preferences: WidgetTargetPreferences,
): Promise<WidgetTargetState> => {
  let state: StoredProfileState;
  try {
    state = await read();
  } catch (error) {
    if (isCorruptProfilesError(error)) return { kind: "corrupt" };
    throw error;
  }
  return resolveWidgetTarget(state, preferences);
};

/** Text for any target that can't be read, including unreadable storage. */
export const describeTargetState = (
  state: Exclude<WidgetTargetState, { kind: "ok" }>,
): { title: string; subtitle: string } => (state.kind === "corrupt" ? CORRUPT_ACCOUNTS : describeTargetProblem(state));

export type AllAccountsTargetState =
  | { kind: "ok"; environment: Environment; targets: WidgetTarget[]; withoutKey: number; scope: string }
  | { kind: "corrupt" };

/** Like {@link loadWidgetTarget}, for the All Accounts widget. `scope` covers every target's scope. */
export const loadAllAccountTargets = async (
  read: () => Promise<StoredProfileState>,
  preferences: WidgetTargetPreferences,
): Promise<AllAccountsTargetState> => {
  let state: StoredProfileState;
  try {
    state = await read();
  } catch (error) {
    if (isCorruptProfilesError(error)) return { kind: "corrupt" };
    throw error;
  }
  const resolved = resolveAllAccountTargets(state, preferences);
  const scope = `all:${resolved.environment}:${getKeyFingerprint(resolved.targets.map((t) => t.scope).join("|"))}`;
  return { kind: "ok", ...resolved, scope };
};
