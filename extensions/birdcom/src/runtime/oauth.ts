import { environment, LocalStorage, OAuth } from "@raycast/api";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { lock } from "proper-lockfile";
import { scopes } from "./catalog";
import { baseUrl } from "./client";
import { oauthConfig } from "./oauth-config";

export const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Bird",
  providerIcon: "bird-rounded.png",
  providerId: "birdcom",
  revocationEndpoint: oauthConfig.revocationUrl,
});

// Only the public client ID lives here. Raycast owns secure token storage.
const registrationKey = `oauth-client:${oauthConfig.registrationUrl}`;

export class SignInRequiredError extends Error {
  constructor() {
    super("Open Connect Workspace to sign in again.");
  }
}

interface AuthorizationOptions {
  interactive?: boolean;
  signal?: AbortSignal;
  callerSignal?: AbortSignal;
}

function waitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    void promise.catch(() => undefined);
    return Promise.reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

class OAuthError extends Error {
  constructor(
    public code: string | undefined,
    status: number,
  ) {
    super(`Bird could not complete sign-in (HTTP ${status}). Try again.`);
  }
}

async function oauthRequest(url: string, body: URLSearchParams | string, signal?: AbortSignal) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": typeof body === "string" ? "application/json" : "application/x-www-form-urlencoded",
    },
    body,
    // Tokens and PKCE verifiers must stay on the configured issuer.
    redirect: "error",
    signal: signal ?? AbortSignal.timeout(30_000),
  });
  const data: unknown = await response.json().catch(() => undefined);
  const record =
    data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : undefined;
  if (!response.ok) {
    const error = record?.error;
    let code = typeof error === "string" ? error : undefined;
    // Bird's IP limiter uses the API error envelope and refuses before exchange.
    // Only that exact refusal proves the saved refresh token is still usable.
    if (response.status === 429 && error && typeof error === "object" && "code" in error && error.code === "E01003")
      code = "temporarily_unavailable";
    throw new OAuthError(code, response.status);
  }
  if (!record) throw new Error("Bird returned an unreadable sign-in response.");
  return record;
}

async function registration(): Promise<string> {
  const saved = await LocalStorage.getItem<string>(registrationKey);
  if (saved) return saved;

  // Tokens from a lost registration cannot be refreshed with a new client ID.
  await client.removeTokens();
  const data = await oauthRequest(
    oauthConfig.registrationUrl,
    JSON.stringify({
      client_name: "Bird for Raycast",
      redirect_uris: [oauthConfig.redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  );
  if (
    typeof data.client_id !== "string" ||
    !data.client_id.trim() ||
    data.token_endpoint_auth_method !== "none" ||
    data.client_secret ||
    !Array.isArray(data.redirect_uris) ||
    !data.redirect_uris.includes(oauthConfig.redirectUri)
  )
    throw new Error("Bird did not return a public OAuth registration.");
  await LocalStorage.setItem(registrationKey, data.client_id);
  return data.client_id;
}

async function exchange(parameters: Record<string, string>, signal?: AbortSignal): Promise<string> {
  const data = await oauthRequest(oauthConfig.tokenUrl, new URLSearchParams(parameters), signal);
  if (
    typeof data.access_token !== "string" ||
    !data.access_token.startsWith("bt_") ||
    typeof data.refresh_token !== "string" ||
    !data.refresh_token ||
    typeof data.expires_in !== "number" ||
    !Number.isFinite(data.expires_in) ||
    data.expires_in <= 0
  )
    throw new Error("Bird returned an incomplete sign-in response. Reconnect Bird.");
  baseUrl(data.access_token);
  await client.setTokens({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in,
    scope: typeof data.scope === "string" ? data.scope : undefined,
  });
  return data.access_token;
}

// Sender and template requests share rotating refresh tokens. Keep registration,
// consent and refresh in one flight within the running command.
interface AuthorizationFlight {
  promise: Promise<string>;
  interactive: boolean;
  reconnect: boolean;
  callerAborted: boolean;
}

let authorization: AuthorizationFlight | undefined;
export async function authorizeBird(
  rejected?: string,
  reconnect = false,
  options: AuthorizationOptions = {},
): Promise<string> {
  const interactive = options.interactive ?? true;
  const waitSignal = options.signal ?? options.callerSignal;
  while (authorization) {
    const current = authorization;
    try {
      const value = await waitWithSignal(current.promise, waitSignal);
      if (value !== rejected && !reconnect) {
        waitSignal?.throwIfAborted();
        return value;
      }
    } catch (error) {
      if (waitSignal?.aborted) throw error;
      if (!current.callerAborted && current.interactive === interactive && !current.reconnect && !reconnect) {
        throw error;
      }
    }
    // Re-evaluate after an incompatible flight (such as a failed passive refresh
    // before Connect Bird, a cancelled optional reconnect before a passive read,
    // or an ordinary lookup joined by a 401 retry).
  }
  waitSignal?.throwIfAborted();
  const flight: AuthorizationFlight = {
    promise: Promise.resolve(""),
    interactive,
    reconnect,
    callerAborted: false,
  };
  flight.promise = (async () => {
    // Widgets and commands run in separate processes but share Raycast's tokens.
    // Serialize selection, refresh/consent and persistence so reconnect wins.
    await mkdir(environment.supportPath, { recursive: true });
    if (waitSignal?.aborted) {
      flight.callerAborted = true;
      waitSignal.throwIfAborted();
    }
    const lockPromise = lock(environment.supportPath, {
      lockfilePath: join(environment.supportPath, "oauth.lock"),
      stale: 60_000,
      retries: { retries: 100, factor: 1, minTimeout: 200, maxTimeout: 200 },
    });
    let release: () => Promise<void>;
    try {
      release = await waitWithSignal(lockPromise, waitSignal);
    } catch (error) {
      void lockPromise.then((unlock) => unlock()).catch(() => undefined);
      if (waitSignal?.aborted) flight.callerAborted = true;
      throw error;
    }
    try {
      if (options.signal?.aborted) {
        flight.callerAborted = true;
        options.signal.throwIfAborted();
      }
      return await authorize(rejected, reconnect, options, () => {
        flight.callerAborted = true;
      });
    } catch (error) {
      if (options.signal?.aborted) flight.callerAborted = true;
      throw error;
    } finally {
      await release();
    }
  })().finally(() => {
    if (authorization === flight) authorization = undefined;
  });
  void flight.promise.catch(() => undefined);
  authorization = flight;
  return waitWithSignal(flight.promise, waitSignal);
}

async function authorize(
  rejected: string | undefined,
  reconnect: boolean,
  { interactive = true, signal, callerSignal }: AuthorizationOptions,
  markCallerAborted: () => void,
): Promise<string> {
  const abortIfCallerCancelled = () => {
    if (callerSignal?.aborted) {
      markCallerAborted();
      callerSignal.throwIfAborted();
    }
  };
  // Widget previews and automatic refreshes must never register or open consent.
  const savedClientId = await LocalStorage.getItem<string>(registrationKey);
  if (!savedClientId) {
    if (!interactive) throw new SignInRequiredError();
    abortIfCallerCancelled();
  }
  const clientId = savedClientId ?? (await registration());
  const stored = await client.getTokens();
  // A fresh PKCE request on an authenticated read resets Raycast's OAuth
  // overlay, leaving the initial connection on "Finalising authorization".
  if (!reconnect && stored?.accessToken && !stored.isExpired() && stored.accessToken !== rejected)
    return stored.accessToken;

  try {
    // Explicit consent can add scopes or select another workspace. Keep the
    // existing grant usable if the user cancels before new tokens are saved.
    if (stored?.accessToken && !reconnect) {
      if (stored.refreshToken) {
        try {
          return await exchange(
            {
              grant_type: "refresh_token",
              client_id: clientId,
              refresh_token: stored.refreshToken,
            },
            signal,
          );
        } catch (error) {
          if (
            !(error instanceof OAuthError) ||
            ![
              "invalid_grant",
              "invalid_client",
              "invalid_request",
              "invalid_scope",
              "unauthorized_client",
              "unsupported_grant_type",
              "temporarily_unavailable",
            ].includes(error.code ?? "")
          ) {
            // A lost response or indeterminate server error may have rotated it.
            // Replaying it on the next widget run would revoke the whole grant.
            await client.removeTokens();
            throw new SignInRequiredError();
          }
          if (error.code !== "invalid_grant") throw error;
        }
      }
      await client.removeTokens();
      if (!interactive) throw new SignInRequiredError();
    }
    if (!interactive) throw new SignInRequiredError();
    abortIfCallerCancelled();
    // authorizationRequest opens Raycast setup UI, which widgets cannot use.
    // Refreshes preserve Raycast's saved revocation metadata without this call.
    const authRequest = await client.authorizationRequest({
      endpoint: oauthConfig.authorizeUrl,
      clientId,
      scope: scopes.join(" "),
    });
    if (authRequest.redirectURI !== oauthConfig.redirectUri)
      throw new Error("Raycast's OAuth callback changed. Update the Bird extension.");
    const { authorizationCode } = await client.authorize(authRequest);
    return await exchange({
      grant_type: "authorization_code",
      client_id: clientId,
      code: authorizationCode,
      code_verifier: authRequest.codeVerifier,
      redirect_uri: authRequest.redirectURI,
    });
  } catch (error) {
    if (error instanceof OAuthError && error.code === "invalid_client") {
      await client.removeTokens();
      await LocalStorage.removeItem(registrationKey);
      throw new Error("Bird's registration is no longer valid. Open the command again to reconnect.");
    }
    throw error;
  }
}
