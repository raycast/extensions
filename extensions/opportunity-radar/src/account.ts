import { LocalStorage, OAuth } from "@raycast/api";

import type { Feed } from "./matching";
import type { Check, Snapshot } from "./radar";

const scope = "raycast:tracks";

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

const prompts = {
  browse: "Sign in to view your saved feeds.",
  create: "Sign in to create a custom feed.",
  manage: "Sign in to manage your feeds.",
  reconnect: "Sign in again to sync your feeds.",
};
export type SignInPurpose = keyof typeof prompts;

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.App,
  providerId: "agentrouter-opportunity-radar",
  providerName: "AgentRouter",
  providerIcon: "agentrouter.png",
  description: prompts.manage,
  // Raycast rejects the entire token set for an HTTP revocation URL on localhost.
  revocationEndpoint: api.startsWith("https://")
    ? api + "/oauth/revoke"
    : undefined,
});

export async function hasSession() {
  return !!(await client.getTokens())?.accessToken;
}

// Identity is optional. A profile timeout must never prevent saving rotated credentials.
async function identity(token: string) {
  try {
    const response = await fetch(api + "/v1/me", {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return;
    const { account } = (await response.json()) as {
      account?: { id: string; email: string };
    };
    if (
      account?.id &&
      typeof account.email === "string" &&
      /^\S+@\S+$/.test(account.email)
    )
      return account;
  } catch {
    return;
  }
}

export async function signedInAccount(owner?: string) {
  if (!owner) return;
  const session = await client.getTokens();
  if (session) return identity(session.accessToken);
}

async function register() {
  const saved = await LocalStorage.getItem<string>(registrationKey);
  if (saved) return saved;
  // Ask Raycast for its exact redirect URI before registering this public client.
  const { redirectURI } = await client.authorizationRequest({
    clientId: "opportunity-radar",
    endpoint: api + "/oauth/authorize",
    scope,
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
  if (!tokens.access_token || tokens.scope !== scope) {
    if (params.grant_type === "refresh_token") throw new SignInRequired();
    throw new AccountError("Reconnect to manage tracks in Raycast.");
  }
  // Settings uses the provider label saved with the token set. Keep the
  // provider ID stable and never show a previous email in the sign-in dialog.
  const account = await identity(tokens.access_token);
  if (
    params.grant_type === "refresh_token" &&
    (await client.getTokens())?.refreshToken !== params.refresh_token
  ) {
    // Logout or a new sign-in won the race with this background refresh.
    return;
  }
  const provider = client.providerName;
  try {
    if (account) client.providerName = account.email;
    await client.setTokens(tokens);
  } catch {
    throw new AccountError(
      "Raycast couldn’t save your sign-in. Please reconnect.",
    );
  } finally {
    client.providerName = provider;
  }
  await LocalStorage.removeItem(signInKey);
  return tokens.access_token;
}

async function access(interactive?: SignInPurpose) {
  const session = interactive ? undefined : await client.getTokens();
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
  client.description = prompts[interactive ?? "reconnect"];
  const request = await client.authorizationRequest({
    clientId: id,
    endpoint: api + "/oauth/authorize",
    scope,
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

export type TrackSettings = Feed & {
  hour?: number;
  owner: string;
  revision: number;
  cap: string;
  dailyCap?: string;
  keepStopped?: boolean;
};
export type Estimate = {
  next: string[];
  timezone: string;
  estimate: string;
  estimate24h: string;
  runs24h: number;
  overLimit?: "search" | "day";
  maySkip: boolean;
};

const messages: Record<string, string> = {
  INVALID_SCHEDULE: "Check the time zone, schedule and spending limits.",
  INVALID_FEED: "Check the description and selected sources.",
  PLAN_UNAVAILABLE:
    "Couldn’t prepare your search. Your feed hasn’t changed. Try again.",
  STALE_FEED: "This track has changed. Check its latest settings and results.",
  WRONG_ACCOUNT: "Your account changed. Reopen Manage Feeds.",
  NOT_FOUND: "This track was deleted. Reopen Manage Feeds.",
  JOB_IN_PROGRESS: "A search is already queued or running.",
  TRACK_STOPPED: "Resume updates before running this search.",
  INSUFFICIENT_SCOPE: "Reconnect to manage tracks in Raycast.",
  SCHEDULES_DISABLED: "Tracking is temporarily unavailable.",
  PRICE_UNAVAILABLE: "Pricing is unavailable. Try again shortly.",
  ACCOUNT_RESTRICTED: "Contact AgentRouter support to check your account.",
};

async function request<T>(
  token: string,
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(api + "/v1/raycast/" + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal ?? AbortSignal.timeout(12000),
  });
  if (response.status === 401) return expireSession(token);
  if (!response.ok) {
    const detail = (await response.json().catch(() => null)) as {
      error?: { code?: string };
    } | null;
    throw new AccountError(
      messages[detail?.error?.code ?? ""] ?? "Couldn’t sync tracks. Try again.",
    );
  }
  return response.json() as Promise<T>;
}

let tokenRequest: Promise<string | undefined> | undefined;
function token() {
  tokenRequest ??= access().finally(() => {
    tokenRequest = undefined;
  });
  return tokenRequest;
}
export async function readChecks() {
  const current = await token();
  if (!current) return;
  const data = await request<Snapshot>(current, "feeds");
  // Settings can sign out or switch accounts while the request is in flight.
  return (await client.getTokens())?.accessToken === current ? data : undefined;
}
let connecting: Promise<void> | undefined;
export function signIn(purpose: SignInPurpose) {
  connecting ??= connect(purpose).finally(() => {
    connecting = undefined;
  });
  return connecting;
}
async function connect(purpose: SignInPurpose) {
  await tokenRequest?.catch(() => undefined);
  const current = await access(purpose);
  if (!current) throw new SignInRequired();
}
export async function reconnect(purpose: SignInPurpose = "reconnect") {
  await signIn(purpose);
  const data = await readChecks();
  if (!data) throw new SignInRequired();
  if (!data.canManage) throw new AccountError("Reconnect to manage tracks.");
  return data;
}

async function write<T>(path: string, body: object, signal?: AbortSignal) {
  const current = await token();
  if (!current) throw new SignInRequired();
  return request<T>(current, path, body, signal);
}
export function estimateTrack(settings: TrackSettings, signal: AbortSignal) {
  // Old daily tracks store a UTC hour. The preview endpoint always takes a schedule.
  const preview =
    settings.description || settings.intent
      ? settings
      : { ...settings, cron: "0 " + settings.hour + " * * *", timezone: "UTC" };
  return write<Estimate>("preview", preview, signal);
}
export function saveTrack(settings: TrackSettings) {
  return write<{ id: string; revision: number }>(
    "feeds",
    settings,
    AbortSignal.timeout(30000),
  );
}
export function runTrack(owner: string, track: Check) {
  return write("feeds/" + encodeURIComponent(track.id) + "/run", {
    owner,
    revision: track.revision,
    checked: track.checked ?? null,
  });
}
export function disableTrack(
  action: "stop" | "delete",
  owner: string,
  id: string,
  revision: number,
) {
  return write("feeds/" + encodeURIComponent(id) + "/" + action, {
    owner,
    revision,
  });
}
