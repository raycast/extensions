import { LocalStorage, OAuth, open } from "@raycast/api";

import type { Feed } from "./matching";

export const dashboard =
  "https://www.agentrouter.to/signin?next=/settings/raycast";
export const wallet = "https://www.agentrouter.to/signin?next=/settings/wallet";
export const api = "https://api.agentrouter.to";
const registrationKey = "agentrouter-client-v1";
const signInKey = "agentrouter-sign-in-required";

// OAuth and browser errors can include a callback URL or a private feed draft.
class AccountError extends Error {}
export class SignInRequired extends AccountError {
  constructor() {
    super("Sign in to AgentRouter again.");
  }
}

export function accountErrorMessage(error: unknown) {
  return error instanceof AccountError ? error.message : "Please try again.";
}

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.App,
  providerId: "agentrouter-opportunity-radar",
  providerName: "AgentRouter",
  description:
    "Read your feeds and wallet alerts. Approve paid updates on the dashboard.",
  revocationEndpoint: api + "/oauth/revoke",
});

async function register() {
  const saved = await LocalStorage.getItem<string>(registrationKey);
  if (saved) return saved;
  // Ask Raycast for its exact redirect URI before registering this public client.
  const { redirectURI } = await client.authorizationRequest({
    clientId: "opportunity-radar",
    endpoint: api + "/oauth/authorize",
    scope: "read",
  });
  const response = await fetch(api + "/oauth/register", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Opportunity Radar for Raycast",
      client_uri: "https://github.com/pageonelab/agentrouter-raycast",
      redirect_uris: [redirectURI],
      token_endpoint_auth_method: "none",
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok)
    throw new AccountError("Could not register this installation.");
  const data = (await response.json()) as { client_id?: string };
  if (!data.client_id) throw new AccountError("Missing OAuth client ID.");
  await LocalStorage.setItem(registrationKey, data.client_id);
  return data.client_id;
}

async function expireSession(token: string): Promise<never> {
  // A late 401 must not sign out a session renewed by another command.
  if ((await client.getTokens())?.accessToken !== token)
    throw new AccountError("Session changed. Retry sync.");
  // Persist only a flag so the next widget run can distinguish a revoked
  // session from a user who has never signed in.
  await LocalStorage.setItem(signInKey, true);
  await client.removeTokens();
  throw new SignInRequired();
}

async function exchange(params: Record<string, string>) {
  const response = await fetch(api + "/oauth/token", {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    if (params.grant_type === "refresh_token") {
      if (response.status === 401) throw new SignInRequired();
      if (response.status === 400) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (body?.error === "invalid_grant") throw new SignInRequired();
      }
    }
    throw new AccountError("Could not authorize AgentRouter.");
  }
  const tokens = (await response.json()) as OAuth.TokenResponse;
  if (!tokens.access_token || tokens.scope !== "read")
    throw new AccountError("Expected read-only access.");
  await client.setTokens(tokens);
  await LocalStorage.removeItem(signInKey);
  return tokens.access_token;
}

async function access(interactive: boolean) {
  const session = await client.getTokens();
  if (!session && !interactive) {
    if (await LocalStorage.getItem(signInKey)) throw new SignInRequired();
    return;
  }
  if (session && !session.isExpired()) return session.accessToken;
  const id = await register();
  if (session?.refreshToken) {
    try {
      return await exchange({
        client_id: id,
        grant_type: "refresh_token",
        refresh_token: session.refreshToken,
      });
    } catch (error) {
      if (!(error instanceof SignInRequired)) throw error;
    }
  }
  if (!interactive && session) return expireSession(session.accessToken);
  const request = await client.authorizationRequest({
    clientId: id,
    endpoint: api + "/oauth/authorize",
    scope: "read",
  });
  const { authorizationCode } = await client.authorize(request);
  return exchange({
    client_id: id,
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
  });
}

export async function readChecks() {
  const token = await access(false);
  if (!token) return;
  const response = await fetch(api + "/v1/raycast/feeds", {
    redirect: "error",
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401) return expireSession(token);
  if (!response.ok) throw new AccountError("Could not sync feeds");
  return response.json();
}

export async function reconnect() {
  const token = await access(true);
  if (!token) throw new AccountError("Sign in to AgentRouter to continue.");
  const me = await fetch(api + "/v1/raycast/feeds", {
    redirect: "error",
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(12000),
  });
  if (me.status === 401) return expireSession(token);
  if (!me.ok)
    throw new AccountError("Could not verify your account. Try again.");
  const { owner, enabled } = (await me.json()) as {
    owner: string;
    enabled: boolean;
  };
  return { owner, enabled };
}

export async function reviewChecks(feed: Feed) {
  const { owner, enabled } = await reconnect();
  if (!enabled)
    throw new AccountError(
      "Daily updates are unavailable. You can still save this feed locally.",
    );
  const { id, name, sources, products, terms } = feed;
  await open(
    dashboard +
      "#draft=" +
      encodeURIComponent(
        JSON.stringify({ owner, id, name, sources, products, terms }),
      ),
  );
}
