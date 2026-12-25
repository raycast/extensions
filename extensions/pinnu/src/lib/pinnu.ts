/**
 * The connection to Raycast: tokens in Raycast's OAuth storage, the client id (public) in the
 * extension's encrypted LocalStorage.
 */
import { LocalStorage, OAuth } from "@raycast/api";

import { createApi, createAuth, SERVER, type Authorization, type Client } from "./core";

const oauth = new OAuth.PKCEClient({
  // raycast://oauth: Pinnu's approval page shows it as an app on this computer.
  redirectMethod: OAuth.RedirectMethod.App,
  providerName: "Pinnu",
  providerIcon: "extension-icon.png",
  providerId: "pinnu",
  description: "Connect your Pinnu account",
});

const CLIENT = "client";

const auth = createAuth({
  fetch,
  getTokens: () => oauth.getTokens(),
  setTokens: (tokens) => oauth.setTokens(tokens),
  removeTokens: () => oauth.removeTokens(),
  async getClient() {
    const stored = await LocalStorage.getItem<string>(CLIENT);
    return stored ? (JSON.parse(stored) as Client) : undefined;
  },
  setClient: (client) =>
    client ? LocalStorage.setItem(CLIENT, JSON.stringify(client)) : LocalStorage.removeItem(CLIENT),
  async request(clientId) {
    const url = await oauth.authorizationRequest({
      endpoint: `${SERVER}/auth/v1/oauth/authorize`,
      clientId,
      scope: "email",
    });
    return { url, redirectURI: url.redirectURI, codeVerifier: url.codeVerifier };
  },
  async authorize(request: Authorization) {
    const { authorizationCode } = await oauth.authorize(request.url as OAuth.AuthorizationRequest);
    return authorizationCode;
  },
});

export const pinnu = createApi(auth, fetch);
