// The Raycast side of the send: LocalStorage, the PKCE client's tokens and browser step, the Server preference. The
// rest of lib/ imports nothing from @raycast/api, so its tests run in plain Node.

import { Clipboard, getPreferenceValues, LocalStorage, OAuth } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { Auth, Authorization, Authorizer, TokenResponse, Tokens, TokenStore } from "./auth";
import type { Capture } from "./capture";
import { Queue } from "./queue";
import { Deps } from "./send";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.ClientIdMetadataDocument,
  providerName: "todopia",
  providerIcon: "icon.png",
  description: "Connect todopia to add tasks from Raycast.",
});

const tokens: TokenStore = {
  async get(): Promise<Tokens | undefined> {
    const t = await client.getTokens();
    if (!t) return undefined;
    // A token set without expiresIn cannot say when it expires: treat it as expired, so it is refreshed.
    const expired = t.expiresIn === undefined ? true : t.isExpired();
    return { accessToken: t.accessToken, refreshToken: t.refreshToken, expired };
  },
  async set(r: TokenResponse): Promise<void> {
    await client.setTokens(r);
  },
  async remove(): Promise<void> {
    await client.removeTokens();
  },
};

const authorizer: Authorizer = {
  async authorize(endpoint: string, scope: string, resource: string): Promise<Authorization> {
    const req = await client.authorizationRequest({ endpoint, scope, extraParameters: { resource } });
    const { authorizationCode } = await client.authorize(req);
    return {
      code: authorizationCode,
      verifier: req.codeVerifier,
      redirectURI: req.redirectURI,
      clientId: req.clientId,
    };
  },
};

/** signedIn reports whether a sign-in is stored (Quick Add then closes Raycast at once; else the sign-in needs it). */
export async function signedIn(): Promise<boolean> {
  return (await client.getTokens()) !== undefined;
}

/** server is the Server preference without a trailing slash; todopia.app when it is empty. */
export function server(): string {
  const { server } = getPreferenceValues<Preferences>();
  return normalizeServer(server);
}

export function normalizeServer(value: string | undefined): string {
  const s = (value ?? "").trim().replace(/\/+$/, "");
  return s === "" ? "https://todopia.app" : s;
}

export const queue = new Queue({
  getItem: (k) => LocalStorage.getItem(k),
  setItem: (k, v) => LocalStorage.setItem(k, v),
  removeItem: (k) => LocalStorage.removeItem(k),
  allItems: () => LocalStorage.allItems(),
});

/** deps are a run's: interactive when the person started it. */
export function deps(interactive: boolean): Deps {
  const s = server();
  return {
    queue,
    auth: new Auth(fetch, s, tokens, authorizer),
    fetch,
    server: s,
    now: Date.now,
    owner: randomUUID(),
    interactive,
    onRefused: async (c: Capture) => {
      await Clipboard.copy(c.notes ? `${c.title}\n${c.notes}` : c.title);
    },
  };
}
