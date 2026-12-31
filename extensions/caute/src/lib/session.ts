/**
 * Signing in to Caute from Raycast: OAuth 2.1 with PKCE as the registered client `caute-raycast`. Raycast keeps the
 * tokens. Caute's refresh tokens work once, and using one twice disconnects the app, so a refresh holds a lock that
 * every command shares: two started together take turns.
 */

import { mkdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { environment, OAuth } from "@raycast/api";
import { API, caute, CauteError, type TokenSource } from "./http";
import { shared } from "./shared";

const CLIENT_ID = "caute-raycast";
const SCOPES = "items:write items:read search notes:write";
const LOCK_STALE_MS = 30_000;

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Caute",
  providerIcon: "icon.png",
  providerId: "caute",
  description: "Connect your Caute account to save things and find them again.",
});

async function json(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) throw new CauteError("Can't reach Caute to sign in. Check your connection and try again.");
  return (await response.json()) as Record<string, unknown>;
}

async function endpoints() {
  const resource = await json(`${API}/.well-known/oauth-protected-resource`);
  const issuer = String((resource.authorization_servers as string[])[0]).replace(/\/+$/, "");
  const server = await json(`${issuer}/.well-known/oauth-authorization-server`);
  return {
    resource: String(resource.resource),
    authorize: String(server.authorization_endpoint),
    token: String(server.token_endpoint),
  };
}

async function exchange(endpoint: string, form: Record<string, string>) {
  const response = await fetch(endpoint, { method: "POST", body: new URLSearchParams(form) }).catch(() => null);
  if (!response) throw new CauteError("Can't reach Caute to sign in. Check your connection and try again.");
  return { status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
}

async function signIn(): Promise<string> {
  const at = await endpoints();
  const request = await client.authorizationRequest({
    endpoint: at.authorize,
    clientId: CLIENT_ID,
    scope: SCOPES,
    extraParameters: { resource: at.resource },
  });
  const { authorizationCode } = await client.authorize(request);
  const { status, body } = await exchange(at.token, {
    grant_type: "authorization_code",
    code: authorizationCode,
    client_id: CLIENT_ID,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
    resource: at.resource,
  });
  if (status !== 200) throw new CauteError("Caute didn't sign you in. Try again.", status);
  return keep(body);
}

async function keep(body: Record<string, unknown>): Promise<string> {
  await client.setTokens({
    accessToken: String(body.access_token),
    refreshToken: String(body.refresh_token),
    expiresIn: Number(body.expires_in),
    scope: typeof body.scope === "string" ? body.scope : SCOPES,
  });
  return String(body.access_token);
}

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  await mkdir(environment.supportPath, { recursive: true });
  const lock = join(environment.supportPath, "refresh.lock");
  for (let waited = 0; ; waited += 100) {
    try {
      await mkdir(lock);
      break;
    } catch {
      const made = await stat(lock).catch(() => null);
      if (made && Date.now() - made.mtimeMs > LOCK_STALE_MS) await rm(lock, { recursive: true, force: true });
      if (waited > LOCK_STALE_MS) throw new CauteError("Another Caute command is still signing in. Try again.");
      await new Promise((done) => setTimeout(done, 100));
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

/** A new token for one that lapsed or was refused, or "" when Caute has ended the connection. */
function renew(refused?: string): Promise<string> {
  return inTurn(async () => {
    // Read again now it is our turn: another command may have renewed it already.
    const kept = await client.getTokens();
    if (!kept) return "";
    if (refused ? kept.accessToken !== refused : !kept.isExpired()) return kept.accessToken;
    if (!kept.refreshToken) return "";
    const at = await endpoints();
    const { status, body } = await exchange(at.token, {
      grant_type: "refresh_token",
      refresh_token: kept.refreshToken,
      client_id: CLIENT_ID,
      resource: at.resource,
    });
    if (status === 200) return keep(body);
    if (status !== 400) throw new CauteError("Caute is busy. Try again in a moment.", status);
    await client.removeTokens();
    return "";
  });
}

/** One sign-in, however many requests find they need it: a form asks for its tags and its spaces at the same moment. */
const connect = shared(async (refused?: string) => (await renew(refused)) || signIn());

const tokens: TokenSource = {
  async token() {
    const kept = await client.getTokens();
    if (kept && !kept.isExpired()) return kept.accessToken;
    return connect();
  },
  rejected: (refused) => connect(refused),
};

export const api = caute({ tokens });
