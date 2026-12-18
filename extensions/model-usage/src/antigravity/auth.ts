/**
 * The Antigravity CLI's Google sign-in: read from the macOS Keychain or the CLI's token file, refreshed
 * in memory when stale. Nothing is ever written back to the CLI's stores.
 */
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { httpFetch, type HttpFetchResult } from "../agents/http.ts";
import type { AntigravityError } from "./types.ts";

const run = promisify(execFile);

/** Where `agy` keeps its sign-in: a go-keyring Keychain item, or a JSON file on other platforms. */
const STORE = {
  keychainService: "gemini",
  keychainAccount: "antigravity",
  base64Marker: "go-keyring-base64:",
  tokenFile: join(homedir(), ".gemini", "antigravity-cli", "antigravity-oauth-token"),
};

/** Antigravity's installed-app OAuth client (RFC 8252): public, the same one the CLI uses, not a user secret. */
const GOOGLE_CLIENT = {
  tokenUrl: "https://oauth2.googleapis.com/token",
  id: "1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com",
  secret: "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",
};

/** A token this close to expiry is treated as expired. */
const EXPIRY_MARGIN_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

export type AntigravityOAuthToken = { access_token: string; refresh_token?: string; expiry?: string };
export type AntigravityOAuthCredentials = { token: AntigravityOAuthToken; auth_method?: string };
export type AntigravityRefreshResult = { accessToken: string; expiresIn: number } | { error: AntigravityError };

type CredentialReader = () => Promise<AntigravityOAuthCredentials | null>;
type TokenRefresher = (refreshToken: string, timeoutMs: number) => Promise<AntigravityRefreshResult | null>;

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

/** Thrown by resolveAntigravityAccessToken when Google refused or couldn't refresh the sign-in. */
export class AntigravityAccessError extends Error {
  public readonly error: AntigravityError;

  constructor(error: AntigravityError) {
    super(error.message);
    this.name = "AntigravityAccessError";
    this.error = error;
  }
}

// ---- Reading the stored sign-in ----

function filled(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The stored JSON as credentials, when it has an access token at least. */
function credentialsFrom(json: unknown): AntigravityOAuthCredentials | null {
  if (!isRecord(json) || !isRecord(json.token)) return null;
  const stored = json.token;
  const access = filled(stored.access_token);
  if (!access) return null;
  const token = { access_token: access, refresh_token: filled(stored.refresh_token), expiry: filled(stored.expiry) };
  return { token, auth_method: filled(json.auth_method) };
}

/** The Keychain item's text: plain JSON, or JSON that go-keyring wrapped in base64. */
export function parseAntigravityKeyringSecret(itemText: string | Buffer): AntigravityOAuthCredentials | null {
  const text = itemText.toString().trim();
  const json = text.startsWith(STORE.base64Marker)
    ? Buffer.from(text.slice(STORE.base64Marker.length), "base64").toString("utf-8")
    : text;
  try {
    return credentialsFrom(JSON.parse(json));
  } catch {
    return null;
  }
}

async function fromKeychain(timeoutMs: number): Promise<AntigravityOAuthCredentials | null> {
  const args = ["find-generic-password", "-a", STORE.keychainAccount, "-s", STORE.keychainService, "-w"];
  try {
    const item = await run("security", args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 });
    return parseAntigravityKeyringSecret(item.stdout);
  } catch {
    return null;
  }
}

async function fromTokenFile(): Promise<AntigravityOAuthCredentials | null> {
  try {
    return credentialsFrom(JSON.parse(await readFile(STORE.tokenFile, "utf-8")));
  } catch {
    return null;
  }
}

/** The CLI's sign-in: the Keychain on macOS first, then the token file. Null when neither has one. */
export async function readAntigravityOAuthCredentials(
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<AntigravityOAuthCredentials | null> {
  const keychain = process.platform === "darwin" ? await fromKeychain(timeoutMs) : null;
  return keychain ?? fromTokenFile();
}

/** Which sign-in the credentials are: the refresh token, or the access token when there's none. */
function accountKeyOf({ token }: AntigravityOAuthCredentials): string {
  return token.refresh_token ?? token.access_token;
}

/**
 * Which Antigravity sign-in is stored, for keying caches: the refresh token (or access token without one).
 * Secret: callers must hash it before storing it anywhere.
 */
export async function readAntigravityAccountKey(
  readCredentials: CredentialReader = readAntigravityOAuthCredentials,
): Promise<string | null> {
  const credentials = await readCredentials().catch(() => null);
  return credentials && accountKeyOf(credentials);
}

// ---- Access tokens ----

function expiresAfter(expiresAtMs: number, nowMs: number): boolean {
  return expiresAtMs - EXPIRY_MARGIN_MS > nowMs;
}

/** Whether the stored access token has more than a minute left. */
export function isAntigravityAccessTokenFresh(token: AntigravityOAuthToken, at = Date.now()): boolean {
  const expiresAtMs = token.expiry ? Date.parse(token.expiry) : NaN;
  return Boolean(token.access_token) && Number.isFinite(expiresAtMs) && expiresAfter(expiresAtMs, at);
}

/** The last refreshed token, in memory only, tied to the sign-in it came from. */
let refreshed: { account: string; accessToken: string; expiresAtMs: number } | null = null;

/** Test-only: clear the in-memory access-token cache. */
export function clearAntigravityAccessTokenCache(): void {
  refreshed = null;
}

/**
 * A usable access token for the Antigravity sign-in, refreshed in memory when stale (never written back).
 * Null when there's no sign-in; throws AntigravityAccessError when the refresh fails (invalid_grant reads
 * as an expired sign-in).
 */
export async function resolveAntigravityAccessToken(
  options: {
    timeoutMs?: number;
    readCredentials?: CredentialReader;
    refreshToken?: TokenRefresher;
    nowMs?: number;
  } = {},
): Promise<string | null> {
  const { timeoutMs = REQUEST_TIMEOUT_MS, nowMs = Date.now() } = options;
  const credentials = await (options.readCredentials ?? readAntigravityOAuthCredentials)();
  if (!credentials) {
    refreshed = null;
    return null;
  }

  const account = accountKeyOf(credentials);
  if (refreshed?.account === account && expiresAfter(refreshed.expiresAtMs, nowMs)) return refreshed.accessToken;
  if (isAntigravityAccessTokenFresh(credentials.token, nowMs)) return credentials.token.access_token;

  const refreshToken = credentials.token.refresh_token;
  if (!refreshToken) return null;
  const outcome = await (options.refreshToken ?? refreshAntigravityAccessToken)(refreshToken, timeoutMs);
  if (!outcome) return null;
  if ("error" in outcome) throw new AntigravityAccessError(outcome.error);

  refreshed = { account, accessToken: outcome.accessToken, expiresAtMs: nowMs + outcome.expiresIn * 1000 };
  return outcome.accessToken;
}

/** Asks Google for a new access token. The result stays in memory; the CLI's store is left alone. */
export async function refreshAntigravityAccessToken(
  grant: string,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<AntigravityRefreshResult> {
  const form = new URLSearchParams();
  form.set("client_id", GOOGLE_CLIENT.id);
  form.set("client_secret", GOOGLE_CLIENT.secret);
  form.set("refresh_token", grant);
  form.set("grant_type", "refresh_token");
  const formHeaders = { "Content-Type": "application/x-www-form-urlencoded" };
  const reply = await httpFetch({
    url: GOOGLE_CLIENT.tokenUrl,
    method: "POST",
    headers: formHeaders,
    body: `${form}`,
    timeoutMs,
  });
  return parseAntigravityRefreshResult(reply);
}

/** Google's token endpoint reply as a fresh token or an error; invalid_grant means sign in again. */
export function parseAntigravityRefreshResult(result: HttpFetchResult): AntigravityRefreshResult {
  if (result.error) {
    const grantRevoked = (result.errorBody as { error?: unknown } | undefined)?.error === "invalid_grant";
    return {
      error: grantRevoked
        ? antigravitySignInExpired()
        : antigravityHttpError(result, "Refreshing the Antigravity sign-in"),
    };
  }
  const reply = (result.data ?? {}) as { access_token?: unknown; expires_in?: unknown };
  const accessToken = filled(reply.access_token);
  const expiresIn = reply.expires_in;
  if (accessToken && typeof expiresIn === "number" && Number.isFinite(expiresIn)) return { accessToken, expiresIn };
  return { error: { type: "api_error", message: "Unexpected reply when refreshing the Antigravity sign-in." } };
}
