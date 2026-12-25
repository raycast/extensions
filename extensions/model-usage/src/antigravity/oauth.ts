/**
 * Antigravity usage straight from Google with the CLI's stored sign-in, for when no language server is
 * running: the Cloud Code quota summary, plus the account's email (OpenID userinfo) and plan (loadCodeAssist).
 */
import * as os from "node:os";

import { httpFetch } from "../agents/http.ts";
import { AntigravityAccessError, antigravityHttpError, resolveAntigravityAccessToken } from "./auth.ts";
import * as parser from "./parser.ts";
import type { AntigravityError, AntigravityIdentity, AntigravityUsage } from "./types.ts";

const CLOUD_CODE = "https://daily-cloudcode-pa.googleapis.com/v1internal";
const ENDPOINTS = {
  quotaSummary: `${CLOUD_CODE}:retrieveUserQuotaSummary`,
  codeAssist: `${CLOUD_CODE}:loadCodeAssist`,
  userInfo: "https://openidconnect.googleapis.com/v1/userinfo",
};
const GOOGLE_TIMEOUT_MS = 15_000;
/** Cloud Code expects an Antigravity client. */
const USER_AGENT = `antigravity/1.11.3 ${os.type()}/${os.arch()}`;

type Reply = { data: unknown; error: AntigravityError | null };
type JsonBody = Record<string, unknown>;
type UsageReply = { usage: AntigravityUsage | null; error: AntigravityError | null };

/** The access token to use; null when there's no sign-in. */
export type AccessTokenResolver = () => Promise<string | null>;
export type JsonPoster = (url: string, token: string, body: JsonBody, timeoutMs: number) => Promise<Reply>;
export type JsonGetter = (url: string, token: string, timeoutMs: number) => Promise<Reply>;

/**
 * One Google request: POST with a JSON body when one is given, GET otherwise. httpFetch honours
 * HTTPS_PROXY / NO_PROXY and tells 401, 429 (with Retry-After) and 5xx apart.
 */
async function callGoogle(url: string, token: string, timeoutMs: number, json?: JsonBody): Promise<Reply> {
  const headers: Record<string, string> = { "User-Agent": USER_AGENT };
  if (json) headers["Content-Type"] = "application/json";
  const body = json ? JSON.stringify(json) : undefined;
  const reply = await httpFetch({ url, method: json ? "POST" : "GET", token, headers, body, timeoutMs });
  return reply.error
    ? { data: null, error: antigravityHttpError(reply, "Antigravity Cloud Code request") }
    : { data: reply.data, error: null };
}

const postToGoogle: JsonPoster = (url, token, body, timeoutMs) => callGoogle(url, token, timeoutMs, body);
const getFromGoogle: JsonGetter = (url, token, timeoutMs) => callGoogle(url, token, timeoutMs);

/** A token, nothing (no sign-in), or the sign-in error that stopped the refresh. */
async function accessToken(
  resolve: AccessTokenResolver,
): Promise<{ token: string | null } | { failure: AntigravityError }> {
  try {
    return { token: await resolve() };
  } catch (error) {
    if (error instanceof AntigravityAccessError) return { failure: error.error };
    throw error;
  }
}

/** Email and plan, asked for together; each is null when its own request fails. */
async function identityFor(
  token: string,
  post: JsonPoster,
  get: JsonGetter,
  timeoutMs: number,
): Promise<AntigravityIdentity> {
  const [codeAssist, userInfo] = await Promise.all([
    post(ENDPOINTS.codeAssist, token, {}, timeoutMs),
    get(ENDPOINTS.userInfo, token, timeoutMs),
  ]);
  const email = userInfo.error ? null : parser.extractEmailFromUserInfo(userInfo.data);
  const plan = codeAssist.error ? null : parser.extractAntigravityPlanFromLoadCodeAssist(codeAssist.data);
  return { email, plan };
}

/**
 * Fetch Antigravity quota via stored Google OAuth credentials (no local language_server).
 * Returns null when no credentials are stored (caller should keep the probe error).
 */
export async function fetchAntigravityOauthUsage(
  getToken: AccessTokenResolver = resolveAntigravityAccessToken,
  post: JsonPoster = postToGoogle,
  get: JsonGetter = getFromGoogle,
  timeoutMs = GOOGLE_TIMEOUT_MS,
): Promise<UsageReply | null> {
  const signIn = await accessToken(getToken);
  if ("failure" in signIn) return { usage: null, error: signIn.failure };
  const { token } = signIn;
  if (!token) return null;

  const [quota, identity] = await Promise.all([
    post(ENDPOINTS.quotaSummary, token, {}, timeoutMs),
    identityFor(token, post, get, timeoutMs),
  ]);
  return quota.error
    ? { usage: null, error: quota.error }
    : parser.parseAntigravityQuotaSummaryResponse(quota.data, identity);
}

/**
 * Just the account email and plan, for quotas that came from the CLI. Null when there's no usable
 * sign-in or Google answered neither request.
 */
export async function fetchAntigravityIdentity(
  getToken: AccessTokenResolver = resolveAntigravityAccessToken,
  post: JsonPoster = postToGoogle,
  get: JsonGetter = getFromGoogle,
  timeoutMs = GOOGLE_TIMEOUT_MS,
): Promise<AntigravityIdentity | null> {
  const signIn = await accessToken(getToken);
  if (!("token" in signIn) || !signIn.token) return null;
  const identity = await identityFor(signIn.token, post, get, timeoutMs);
  return identity.email || identity.plan ? identity : null;
}
