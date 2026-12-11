// Talks to Kern: signs in through Kern's own OAuth server (the one claude.ai uses) and calls the
// tools of Kern's connector, the MCP server, over plain HTTP. No new API: every task rule lives on the
// server, as it does for Claude.
import { rmSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";

import { Cache, LocalStorage, OAuth, environment } from "@raycast/api";

import { announceChange } from "./changes";

// The project's own address, the same server as api.kern.do (same tokens, so a sign-in made there keeps working).
// Not api.kern.do, because some VPNs' ad blockers don't let it through; Kern's apps do the same
// (`SyncClient.reachableURL`, docs/debriefs/vpn-sync.md). The sign-in page itself is still on kern.do.
const PROJECT = "https://jwvdhrudueweqzgqdjph.supabase.co";
const AUTH = `${PROJECT}/auth/v1`;
export const MCP_URL = `${PROJECT}/functions/v1/mcp`;
export const FUNCTIONS = `${PROJECT}/functions/v1`;
/** The project's public anon key: it ships in every Kern app and on the Connect Kern page. */
export const ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp3dmRocnVkdWV3ZXF6Z3FkanBoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE1NzI3MjcsImV4cCI6MjEwNzE0ODcyN30.Q64-FbPhWlmM1b2r0FWaexFDTcrmlpqdzPKckrqeb2s";
const SCOPE = "email offline_access";
const CLIENT_KEY = "kern.oauth-client";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Kern",
  providerIcon: "extension-icon.png",
  providerId: "kern",
  description: "Connect Raycast to your Kern account. Your browser opens Kern's sign-in page; press Allow.",
});

// ---------------------------------------------------------------- sign-in

/** Raycast's static redirect for every extension, registered once with Kern's OAuth server (RFC 7591,
 *  as claude.ai registers itself). The id is kept per redirect address, so a changed address registers again. */
async function clientId(redirectURI: string): Promise<string> {
  const saved = await LocalStorage.getItem<string>(CLIENT_KEY);
  if (saved) {
    const { id, redirect } = JSON.parse(saved) as { id: string; redirect: string };
    if (redirect === redirectURI) return id;
  }
  const res = await fetch(`${AUTH}/oauth/clients/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Raycast",
      redirect_uris: [redirectURI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  if (!res.ok) throw new Error(`Kern's sign-in didn't accept Raycast (${res.status}): ${await res.text()}`);
  const { client_id } = (await res.json()) as { client_id: string };
  await LocalStorage.setItem(CLIENT_KEY, JSON.stringify({ id: client_id, redirect: redirectURI }));
  return client_id;
}

async function tokenRequest(params: Record<string, string>): Promise<OAuth.TokenResponse> {
  const res = await fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new Error(`Kern's sign-in failed (${res.status}): ${await res.text()}`);
  return (await res.json()) as OAuth.TokenResponse;
}

async function signIn(): Promise<string> {
  // the redirect address is Raycast's; ask for it first, then register it under that address
  const probe = await client.authorizationRequest({
    endpoint: `${AUTH}/oauth/authorize`,
    clientId: "kern",
    scope: SCOPE,
  });
  const id = await clientId(probe.redirectURI);
  const request = await client.authorizationRequest({
    endpoint: `${AUTH}/oauth/authorize`,
    clientId: id,
    scope: SCOPE,
  });
  const { authorizationCode } = await client.authorize(request);
  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code: authorizationCode,
    redirect_uri: request.redirectURI,
    client_id: id,
    code_verifier: request.codeVerifier,
  });
  await client.setTokens(tokens);
  announceChange();
  return tokens.access_token;
}

/** Whether Raycast can show its Connect overlay here: only a command with a window. A widget runs without anyone asking,
 *  so Raycast refuses a sign-in there; its Sign in action opens Sign in to Kern. */
const canSignIn = () => environment.entryPointMode === "view" && environment.entryPointType !== "widget";

/** Raycast stops a widget after 30 seconds with an error of its own, so a widget gives up on a stalled request sooner. */
const patience = () => (environment.entryPointType === "widget" ? AbortSignal.timeout(12_000) : undefined);

/** A fresh access token, or null when Kern refused the refresh token (signed out elsewhere, expired): then
 *  sign in again. Offline, a timeout or a server error throws instead, so you stay signed in for next time. */
async function refresh(refreshToken: string): Promise<string | null> {
  const saved = await LocalStorage.getItem<string>(CLIENT_KEY);
  if (!saved) return null;
  const res = await fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: (JSON.parse(saved) as { id: string }).id,
    }),
    signal: patience(),
  });
  if (res.status === 400 || res.status === 401) return null;
  if (!res.ok) throw new Error(`Kern's sign-in didn't answer (${res.status})`);
  const tokens = (await res.json()) as OAuth.TokenResponse;
  // a refresh may not hand back a new refresh token; keep the old one then
  await client.setTokens({ ...tokens, refresh_token: tokens.refresh_token ?? refreshToken });
  return tokens.access_token;
}

/** No Kern sign-in on this Mac (never signed in, Raycast's Log Out, or Kern no longer takes it), in a command with no
 *  window (Add Task, Raycast AI's tools) or a widget, where Raycast can't show its Connect overlay: Sign in to Kern does. */
export class SignedOut extends Error {
  constructor(why?: string) {
    super(`${why ? `${why}. ` : ""}Raycast isn't signed in to Kern. Run Sign in to Kern in Raycast first.`);
  }
}

/** Forgets this Mac's Kern sign-in, as Raycast's own Log Out does, and the copies of tasks, spaces and labels the lists
 *  keep for a quick start: the next command signs in again and nothing of this account shows to the next one. */
export async function signOut(): Promise<void> {
  await client.removeTokens();
  // every list's saved copy lives in the extension's cache folder (each hook in its own subfolder)
  rmSync(new Cache().storageDirectory, { recursive: true, force: true });
  announceChange();
}

let pending: Promise<string> | null = null;

/** A valid access token: the stored one, a refreshed one, or a fresh sign-in (Raycast's Connect overlay, which only a
 *  command with a window can show; elsewhere SignedOut). */
export function accessToken(force = false): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const set = await client.getTokens();
      if (set?.accessToken && !force && !set.isExpired()) return set.accessToken;
      if (set?.refreshToken) {
        const fresh = await refresh(set.refreshToken);
        if (fresh) return fresh;
        // refused, but a widget running beside this one may be renewing the sign-in right now: then that one counts
        for (const wait of [0, 1000]) {
          await pause(wait);
          const now = await client.getTokens();
          if (now?.accessToken && now.refreshToken !== set.refreshToken && !now.isExpired()) return now.accessToken;
        }
      }
      await client.removeTokens();
      if (!canSignIn()) throw new SignedOut();
      return signIn();
    })().finally(() => {
      pending = null;
    });
  }
  return pending;
}

// ---------------------------------------------------------------- the connector

export class KernError extends Error {}

let rpcId = 0;

/** Calls one tool of Kern's connector and returns its JSON answer. A refused call (a task rule said no)
 *  throws KernError with the server's own words. */
/** One JSON-RPC request to the connector, signed in. Refused even with a fresh token (switched off in Kern's Settings,
 *  or the sign-in taken back): the sign-in on this Mac is forgotten, and a command with a window signs in again (Raycast's
 *  Connect overlay), one without says to run Sign in to Kern, with Kern's reason. */
async function rpc(method: string, params: Record<string, unknown>): Promise<Response> {
  const send = async (token: string) =>
    fetch(MCP_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
      signal: patience(),
    });
  let res = await send(await accessToken());
  if (res.status === 401) res = await send(await accessToken(true));
  if (res.status === 401) {
    const why = /error_description="([^"]*)"/.exec(res.headers.get("www-authenticate") ?? "")?.[1];
    await client.removeTokens();
    if (!canSignIn()) throw new SignedOut(why);
    res = await send(await accessToken());
  }
  if (!res.ok) throw new Error(`Kern didn't answer (${res.status})`);
  return res;
}

/** Whether Kern takes this Mac's sign-in, asked of the connector itself (the tool list: no tasks read). */
export async function check(): Promise<void> {
  await rpc("tools/list", {});
}

export async function call<T>(tool: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await rpc("tools/call", { name: tool, arguments: args });
  const body = await res.text();
  // the server answers as an event stream (`data: {...}` lines) or as plain JSON
  const json = body.trimStart().startsWith("{")
    ? body
    : body
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .pop();
  if (!json) throw new Error("Kern's answer was empty");
  const message = JSON.parse(json) as {
    result?: { content?: { type: string; text: string }[]; isError?: boolean };
    error?: { message: string };
  };
  if (message.error) throw new Error(message.error.message);
  const text = message.result?.content?.find((c) => c.type === "text")?.text ?? "";
  if (message.result?.isError) throw new KernError(text.replace(/^MCP error -?\d+:\s*/, ""));
  if (!/^(get|list|search)_/.test(tool)) announceChange();
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

function claims(token: string): { sub: string; email?: string } {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as { sub: string; email?: string };
}

/** The signed-in account, read from the token (it never leaves this Mac): its id and its email. */
export async function account(): Promise<{ id: string; email: string | null }> {
  const payload = claims(await accessToken());
  return { id: payload.sub, email: payload.email || null };
}

/** The account whose sign-in is on this Mac, or null when there is none, read from the stored token without asking Kern
 *  (an expired token still names its account; a refresh never changes it). Never signs in. */
export async function storedAccount(): Promise<string | null> {
  const stored = (await client.getTokens())?.accessToken;
  return stored ? claims(stored).sub : null;
}

/** The same, but with none stored it signs in first. The lists key their saved copies by it, so one account's tasks never
 *  show while another is signed in. */
export async function currentAccount(): Promise<string> {
  return (await storedAccount()) ?? claims(await accessToken()).sub;
}

/** The sign-in on this Mac changed to another account while a list was loading (Kern refused the old one and someone
 *  signed in again): that answer belongs to the new account and is never saved under the old one. */
export class AccountChanged extends Error {
  constructor() {
    super("Raycast is now signed in to another Kern account");
  }
}

/** Loads one account's data: the answer counts only if the same account is still signed in when it arrives. A load that
 *  failed because Kern refused the old sign-in and someone signed in as another account says so too (AccountChanged),
 *  so the first account's saved copy leaves the screen. */
export async function asAccount<T>(uid: string, load: () => Promise<T>): Promise<T> {
  let result: T;
  try {
    result = await load();
  } catch (e) {
    // read only what's stored: never open a second sign-in from here
    const stored = await storedAccount();
    if (stored && stored !== uid) throw new AccountChanged();
    throw e;
  }
  if ((await currentAccount()) !== uid) throw new AccountChanged();
  return result;
}
