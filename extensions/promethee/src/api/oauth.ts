import { LocalStorage, OAuth, getPreferenceValues } from "@raycast/api";

import { disconnectAccount, ensureAccessToken, type KeyValueStore, type OAuthDeps } from "./oauth-flow";
import type { TokenResponse } from "./tokens";

interface ExtensionPreferences {
  oauthClientId?: string;
}

const store: KeyValueStore = {
  async get(key) {
    const value = await LocalStorage.getItem<string>(key);
    return typeof value === "string" ? value : undefined;
  },
  async set(key, value) {
    await LocalStorage.setItem(key, value);
  },
  async delete(key) {
    await LocalStorage.removeItem(key);
  },
};

let client: OAuth.PKCEClient | undefined;

function oauthClient(): OAuth.PKCEClient {
  client ??= new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.Web,
    providerName: "Promethee",
    providerIcon: "extension-icon.png",
    description: "Connect your Promethee account. Tokens stay in Raycast's secure storage.",
  });
  return client;
}

function preferenceClientId(): string | undefined {
  try {
    const value = getPreferenceValues<ExtensionPreferences>().oauthClientId?.trim();
    return value || undefined;
  } catch {
    return undefined;
  }
}

function deps(): OAuthDeps {
  const pkce = oauthClient();
  return {
    fetch,
    store,
    preferenceClientId: preferenceClientId(),
    client: {
      async getTokens() {
        const tokens = await pkce.getTokens();
        if (!tokens?.accessToken) return undefined;
        return {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          isExpired: () => tokens.isExpired(),
        };
      },
      async setTokens(tokens: TokenResponse) {
        await pkce.setTokens({
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiresIn: tokens.expires_in,
          scope: tokens.scope,
          idToken: tokens.id_token,
        });
      },
      async removeTokens() {
        await pkce.removeTokens();
      },
      authorizationRequest(options) {
        return pkce.authorizationRequest(options);
      },
      authorize(request) {
        return pkce.authorize(request as OAuth.AuthorizationRequest);
      },
    },
  };
}

export async function getAccessToken(options?: { interactive?: boolean; forceRefresh?: boolean }): Promise<string> {
  return ensureAccessToken(deps(), options);
}

export async function disconnect(): Promise<void> {
  await disconnectAccount(deps());
}
