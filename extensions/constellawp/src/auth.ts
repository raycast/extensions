import { getPreferenceValues } from "@raycast/api";
import { getAccessToken, withAccessToken } from "@raycast/utils";

const { apiToken } = getPreferenceValues<Preferences>();

/**
 * Wraps every command. Today the token comes from the API Token preference
 * and no OAuth flow ever starts. When the SaaS has an OAuth server (lot 8),
 * `authorize` becomes an OAuthService's and nothing else changes.
 */
export const withConstellaWP = withAccessToken({
  personalAccessToken: apiToken?.trim() || undefined,
  // No OAuth yet: an empty token means "no default account", and the commands
  // fall back to the accounts added in Manage Accounts.
  authorize: async () => "",
});

/** The token of the default account (the preference), or undefined. */
export function preferenceToken(): string | undefined {
  try {
    const { token } = getAccessToken();
    return token.trim() !== "" ? token.trim() : undefined;
  } catch {
    return undefined;
  }
}
