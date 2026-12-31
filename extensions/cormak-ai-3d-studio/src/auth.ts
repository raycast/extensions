import { environment, OAuth } from "@raycast/api";
import { mkdir, rmdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { ApiError, apiBase, clientId, request, scope } from "./wire";

export const oauth = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Cormak",
  providerIcon: "extension-icon.png",
  description: "Connect your Cormak account to create and manage 3D models.",
  revocationEndpoint: apiBase + "/revoke",
});

function exchange(fields: Record<string, string>) {
  return request<OAuth.TokenResponse>("/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      resource: apiBase,
      ...fields,
    }),
  });
}

// Commands can run in different workers. Only one worker can rotate the saved
// refresh token, including when an expired access token gets a 401.
async function withSessionLock<T>(work: () => Promise<T>): Promise<T> {
  const lock = join(environment.supportPath, "oauth-refresh");
  const deadline = Date.now() + 45_000;
  await mkdir(environment.supportPath, { recursive: true, mode: 0o700 });
  for (;;) {
    try {
      await mkdir(lock, { mode: 0o700 });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const info = await stat(lock).catch(() => undefined);
      if (info && Date.now() - info.mtimeMs > 180_000)
        await rmdir(lock).catch(() => undefined);
      if (Date.now() > deadline) throw new ApiError(503, "session_busy");
      await setTimeout(200);
    }
  }
  try {
    return await work();
  } finally {
    await rmdir(lock).catch(() => undefined);
  }
}

export async function signIn(signup = false) {
  const authorization = await oauth.authorizationRequest({
    endpoint: apiBase + "/authorize",
    clientId,
    scope,
  });
  const url = new URL(authorization.toURL());
  url.searchParams.set("resource", apiBase);
  if (signup) url.searchParams.set("signup", "1");
  const response = await oauth.authorize({ url: url.href });
  await withSessionLock(async () => {
    const tokens = await exchange({
      grant_type: "authorization_code",
      code: response.authorizationCode,
      redirect_uri: authorization.redirectURI,
      code_verifier: authorization.codeVerifier,
    });
    await oauth.setTokens(tokens);
  });
}

export const signOut = () => withSessionLock(() => oauth.removeTokens());

async function accessToken(stale?: string) {
  const current = await oauth.getTokens();
  if (current && current.accessToken !== stale && !current.isExpired())
    return current.accessToken;
  return withSessionLock(async () => {
    const saved = await oauth.getTokens();
    if (saved && saved.accessToken !== stale && !saved.isExpired())
      return saved.accessToken;
    if (!saved?.refreshToken) throw new ApiError(401, "sign_in_required");
    try {
      const tokens = await exchange({
        grant_type: "refresh_token",
        refresh_token: saved.refreshToken,
      });
      await oauth.setTokens(tokens);
      return tokens.access_token;
    } catch (error) {
      if (error instanceof ApiError && error.code === "invalid_grant") {
        await oauth.removeTokens();
        throw new ApiError(401, "sign_in_required");
      }
      throw error;
    }
  });
}

export async function api<T>(path: string, body?: unknown) {
  const call = (token: string) =>
    request<T>("/v1/" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const token = await accessToken();
  try {
    return await call(token);
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.status !== 401 ||
      error.code !== "invalid_token"
    )
      throw error;
    return call(await accessToken(token));
  }
}
