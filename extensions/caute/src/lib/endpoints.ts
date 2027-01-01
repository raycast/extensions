/** Where signing in happens, as Caute's servers say it, believed only when it is Caute itself over https. */

import { API, APP, CauteError } from "./http";

/** Each request while signing in gives up in time for the lock in session.ts to outlast all three of a refresh. */
export const DISCOVERY_MS = 10_000;
export const TOKEN_MS = 30_000;
export const LOCK_STALE_MS = 60_000;

const UNREACHED = "Can't reach Caute to sign in. Check your connection and try again.";

export interface Endpoints {
  resource: string;
  authorize: string;
  token: string;
}

async function json(url: string): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(DISCOVERY_MS) });
    if (response.ok) return (await response.json()) as Record<string, unknown>;
  } catch {
    // Said below, the same as a refusal.
  }
  throw new CauteError(UNREACHED);
}

/** An address on Caute's own origin, which is https. Anything else could carry a token to somebody else. */
function ours(address: unknown): string {
  const url = typeof address === "string" && URL.canParse(address) ? new URL(address) : null;
  if (url?.origin !== APP || url.username || url.password) {
    throw new CauteError("Caute's sign-in address isn't one this extension knows, so nothing was sent.");
  }
  return url.href;
}

export async function endpoints(): Promise<Endpoints> {
  const resource = await json(`${API}/.well-known/oauth-protected-resource`);
  const issuer = Array.isArray(resource.authorization_servers) ? resource.authorization_servers[0] : null;
  ours(issuer);
  const server = await json(`${APP}/.well-known/oauth-authorization-server`);
  ours(server.issuer);
  return { resource: API, authorize: ours(server.authorization_endpoint), token: ours(server.token_endpoint) };
}

export async function exchange(endpoint: string, form: Record<string, string>) {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      body: new URLSearchParams(form),
      redirect: "error",
      signal: AbortSignal.timeout(TOKEN_MS),
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    // An answer cut off half way holds no token, and must not be kept as if it did.
    if (response.status !== 200 || (body.access_token && body.refresh_token)) return { status: response.status, body };
  } catch {
    // Said below.
  }
  throw new CauteError(UNREACHED);
}
