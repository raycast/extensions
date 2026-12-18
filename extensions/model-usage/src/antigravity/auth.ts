/** The CLI owns its sign-in. Only use an unexpired access token when a file is available. */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { HttpFetchResult } from "../agents/http.ts";
import type { AntigravityError } from "./types.ts";

const tokenFile = join(homedir(), ".gemini", "antigravity-cli", "antigravity-oauth-token");

/** A token this close to expiry is treated as expired. */
const EXPIRY_MARGIN_MS = 60_000;

export type AntigravityOAuthToken = { access_token: string; expiry?: string };
export type AntigravityOAuthCredentials = { token: AntigravityOAuthToken; auth_method?: string };
type CredentialReader = () => Promise<AntigravityOAuthCredentials | null>;

// ---- Errors ----

/** Shown under a sign-in error on the card, like the not-connected card's hint. */
export const ANTIGRAVITY_SIGN_IN_HINT = "After signing in, press ⌘R to check again.";

const SIGN_IN_EXPIRED = "Antigravity sign-in expired. Run `agy login`.";

export function antigravitySignInExpired(): AntigravityError {
  return { type: "unauthorized", message: SIGN_IN_EXPIRED, hint: ANTIGRAVITY_SIGN_IN_HINT };
}

/**
 * A failed Google request as an Antigravity error. Rate limits, server errors and network errors keep
 * their type (and Retry-After), so the hook holds back the last good numbers; a 401 means sign in again.
 */
export function antigravityHttpError(result: HttpFetchResult, what: string): AntigravityError {
  const failure = result.error;
  if (!failure) return { type: "unknown", message: `${what} failed.` };
  if (failure.type === "unauthorized") return antigravitySignInExpired();
  if (failure.type === "unknown") {
    return { type: "api_error", message: result.status ? `${what} failed (HTTP ${result.status}).` : failure.message };
  }
  const retry = failure.retryAt ? { retryAt: failure.retryAt } : {};
  return { type: failure.type, message: failure.message, ...retry };
}

/** Thrown by resolveAntigravityAccessToken when the CLI sign-in has expired. */
export class AntigravityAccessError extends Error {
  public readonly error: AntigravityError;

  constructor(error: AntigravityError) {
    super(error.message);
    this.name = "AntigravityAccessError";
    this.error = error;
  }
}

export async function readAntigravityOAuthCredentials(): Promise<AntigravityOAuthCredentials | null> {
  try {
    const { token } = JSON.parse(await readFile(tokenFile, "utf8"));
    if (typeof token?.access_token !== "string" || !token.access_token.trim()) return null;
    return {
      token: {
        access_token: token.access_token.trim(),
        expiry: typeof token.expiry === "string" ? token.expiry : undefined,
      },
    };
  } catch {
    return null;
  }
}

export async function readAntigravityAccountKey(
  readCredentials: CredentialReader = readAntigravityOAuthCredentials,
): Promise<string | null> {
  const credentials = await readCredentials().catch(() => null);
  return credentials?.token.access_token ?? null;
}

/** Whether the stored access token has more than a minute left. */
export function isAntigravityAccessTokenFresh(token: AntigravityOAuthToken, at = Date.now()): boolean {
  const expiresAtMs = token.expiry ? Date.parse(token.expiry) : NaN;
  return Boolean(token.access_token) && Number.isFinite(expiresAtMs) && expiresAtMs - at > EXPIRY_MARGIN_MS;
}

export async function resolveAntigravityAccessToken(
  readCredentials: CredentialReader = readAntigravityOAuthCredentials,
): Promise<string | null> {
  const credentials = await readCredentials();
  if (!credentials) return null;
  if (!isAntigravityAccessTokenFresh(credentials.token)) throw new AntigravityAccessError(antigravitySignInExpired());
  return credentials.token.access_token;
}
