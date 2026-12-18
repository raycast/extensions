import { LocalStorage, OAuth, open } from "@raycast/api";

import type { Feed } from "./matching";

export const dashboard =
  "https://www.agentrouter.to/signin?next=/settings/raycast";
export const wallet = "https://www.agentrouter.to/signin?next=/settings/wallet";
export const api = "https://api.agentrouter.to";
const registrationKey = "agentrouter-client-v1";

// OAuth and browser errors can include a callback URL or a private feed draft.
class AccountError extends Error {}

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

async function exchange(params: Record<string, string>) {
  const response = await fetch(api + "/oauth/token", {
    method: "POST",
    redirect: "error",
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new AccountError("Could not authorize AgentRouter.");
  const tokens = (await response.json()) as OAuth.TokenResponse;
  if (!tokens.access_token || tokens.scope !== "read")
    throw new AccountError("Expected read-only access.");
  await client.setTokens(tokens);
  return tokens.access_token;
}

async function access(interactive: boolean) {
  if (!interactive && !(await client.getTokens())) return;
  const id = await register();
  const session = await client.getTokens();
  let token = session?.accessToken;
  if (!session || session.isExpired()) {
    if (session?.refreshToken) {
      try {
        token = await exchange({
          client_id: id,
          grant_type: "refresh_token",
          refresh_token: session.refreshToken,
        });
      } catch {
        token = undefined;
      }
    } else token = undefined;
    if (!token && interactive) {
      const request = await client.authorizationRequest({
        clientId: id,
        endpoint: api + "/oauth/authorize",
        scope: "read",
      });
      const { authorizationCode } = await client.authorize(request);
      token = await exchange({
        client_id: id,
        grant_type: "authorization_code",
        code: authorizationCode,
        code_verifier: request.codeVerifier,
        redirect_uri: request.redirectURI,
      });
    }
  }
  return token;
}

export async function readChecks() {
  const token = await access(false);
  if (!token) return;
  const response = await fetch(api + "/v1/raycast/feeds", {
    redirect: "error",
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Could not sync feeds");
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
  if (me.status === 401) await client.removeTokens();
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
