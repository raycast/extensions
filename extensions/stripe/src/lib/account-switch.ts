import type { Environment, StripeProfile } from "@src/types";
import { isEnvironment, maskApiKey, normalizeApiKey } from "@src/lib/profiles";

/**
 * Pure logic for showing and switching the active account (profile) and environment. No Raycast imports.
 */

/** Display order of environments: Live first, so real money is never hidden below the fold. */
export const ENVIRONMENT_ORDER: readonly Environment[] = ["live", "test"];

export const environmentLabel = (env: Environment): string => (env === "test" ? "Test" : "Live");

/** The environments a profile has an API key for, in {@link ENVIRONMENT_ORDER}. */
export const environmentsWithKeys = (
  profile: Pick<StripeProfile, "testApiKey" | "liveApiKey"> | null | undefined,
): Environment[] =>
  ENVIRONMENT_ORDER.filter((env) => !!normalizeApiKey(env === "test" ? profile?.testApiKey : profile?.liveApiKey));

export type AccountScopeValue = { profileId: string; environment: Environment };

/** Encodes a profile and environment as one dropdown value: `<profileId>:<env>`. */
export const encodeAccountScope = (profileId: string, environment: Environment): string =>
  `${profileId}:${environment}`;

/**
 * Decodes {@link encodeAccountScope}. Splits on the last `:` so profile ids that contain `:` survive. Returns `null`
 * for anything that is not `<non-empty id>:<test|live>`.
 */
export const decodeAccountScope = (value: string | null | undefined): AccountScopeValue | null => {
  if (!value) return null;
  const index = value.lastIndexOf(":");
  if (index <= 0) return null;
  const profileId = value.slice(0, index);
  const environment = value.slice(index + 1);
  if (!isEnvironment(environment)) return null;
  return { profileId, environment };
};

/** `Acme GmbH · Live` */
export const formatAccountScope = (profileName: string | undefined, environment: Environment): string =>
  profileName ? `${profileName} · ${environmentLabel(environment)}` : environmentLabel(environment);

/**
 * Titles of the package.json view commands, by command name. Raycast has no API for the running command's title, and
 * importing package.json into the bundle is not reliable, so this is kept in sync by a unit test.
 */
export const COMMAND_TITLES: Readonly<Record<string, string>> = {
  "manage-profiles": "Manage Stripe Accounts",
  "switch-account": "Switch Stripe Account",
  "search-stripe": "Search Stripe",
  "fill-checkout": "Fill Checkout",
  "balance-transactions": "View Balance Transactions",
  balance: "View Balance",
  charges: "View Charges",
  "connected-accounts": "View Connected Accounts",
  events: "View Events",
  "payment-intents": "View Payment Intents",
  "create-a-new-invoice": "Create New Invoice",
  "create-a-new-payment": "Create New Payment",
  "create-a-new-product": "Create New Product",
  "create-a-new-subscription": "Create New Subscription",
  "manage-customers": "Manage Customers & Subscriptions",
  "create-coupon": "Create Coupon",
  "create-coupon-quick": "Create Coupon (Quick)",
  "create-payment-link": "Create Payment Link",
};

/** Title for the navigation bar: the command title with a leading "View " dropped ("View Charges" → "Charges"). */
export const getCommandBaseTitle = (commandName: string | null | undefined): string | undefined => {
  const title = commandName ? COMMAND_TITLES[commandName] : undefined;
  return title?.replace(/^View /, "");
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Builds `<base> · <Profile Name> · Live|Test`.
 *
 * Views written before the title was built here put the account in their own title (`Charges - Acme (Live)`); that
 * suffix is stripped so the account and environment appear once.
 */
export const buildNavigationTitle = (
  base: string | undefined,
  profileName: string | undefined,
  environment: Environment,
): string => {
  let cleanBase = (base ?? "").trim();
  cleanBase = cleanBase.replace(/\s*\((?:Test|Live)(?: Mode)?\)$/, "");
  if (profileName) {
    cleanBase = cleanBase.replace(new RegExp(`\\s+[-·–]\\s+${escapeRegExp(profileName)}$`), "");
  }
  const scope = formatAccountScope(profileName, environment);
  return cleanBase ? `${cleanBase} · ${scope}` : scope;
};

export type AccountScopeEntry = {
  profile: StripeProfile;
  environment: Environment;
  value: string;
  isActive: boolean;
  /** Masked account id and key, never the raw key. */
  subtitle: string;
  keywords: string[];
};

/** Every profile × environment that has a key, in profile order with Live before Test. */
export const listAccountScopes = (
  profiles: StripeProfile[],
  activeProfileId: string | null | undefined,
  activeEnvironment: Environment,
): AccountScopeEntry[] =>
  profiles.flatMap((profile) =>
    environmentsWithKeys(profile).map((environment) => {
      const key = environment === "test" ? profile.testApiKey : profile.liveApiKey;
      const subtitle = [profile.accountId, maskApiKey(key)].filter(Boolean).join(" · ");
      const label = environmentLabel(environment);
      return {
        profile,
        environment,
        value: encodeAccountScope(profile.id, environment),
        isActive: profile.id === activeProfileId && environment === activeEnvironment,
        subtitle,
        keywords: [label, environment, ...profile.name.split(/\s+/).filter(Boolean)],
      };
    }),
  );
