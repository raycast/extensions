/**
 * Plain HTTP client for the Mailvetted API. It takes the key as an argument and does not import
 * @raycast/api, so it can be exercised outside Raycast; `api.ts` wraps it with the preference.
 * API reference: https://mailvetted.com/docs/api
 */

export const API_BASE = "https://mailvetted.com/api/v1";
export const CLIENT_VERSION = "1.0.0";

/** The server waits up to 25 seconds for a slow mail server, so give the socket a little longer. */
const VERIFY_TIMEOUT_MS = 35_000;
const ACCOUNT_TIMEOUT_MS = 10_000;

export type State = "deliverable" | "undeliverable" | "risky" | "unknown";

export type VerifyResult = {
  email: string;
  user?: string | null;
  domain?: string | null;
  state: State;
  category?: string;
  reason: string;
  score: number;
  accept_all?: boolean;
  catch_all_final?: boolean;
  disposable?: boolean;
  role?: boolean;
  free?: boolean;
  mx_record?: string | null;
  smtp_provider?: string | null;
  did_you_mean?: string | null;
  source?: string;
  duration?: number;
  /** Present when the server gave up waiting and suggests trying again (never charged). */
  retry?: boolean;
};

export type Account = {
  email: string;
  credits: number | null;
  available_credits: number;
  unlimited: boolean;
  test_key: boolean;
};

export class MailvettedError extends Error {
  readonly status?: number;
  readonly code?: string;
  /** The key is missing or was refused: the fix is in the extension preferences. */
  readonly needsKey: boolean;
  readonly outOfCredits: boolean;
  /** The input was not an email address; nothing was charged. */
  readonly invalidInput: boolean;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = "MailvettedError";
    this.status = status;
    this.code = code;
    this.needsKey = status === 401 || status === 403;
    this.outOfCredits = status === 402;
    this.invalidInput = status === 422;
  }
}

function friendly(status: number, message: string | undefined): string {
  switch (status) {
    case 401:
      return "Mailvetted did not accept the API key. Check it in the extension preferences.";
    case 402:
      return "Your Mailvetted account is out of credits.";
    case 403:
      return message || "This API key is not allowed to do that (disabled access, key scope or IP restriction).";
    case 422:
      return message || "That is not a valid email address. Nothing was charged.";
    case 429:
      return "Too many requests. Wait a few seconds and try again.";
    default:
      return message || `Mailvetted returned an error (HTTP ${status}).`;
  }
}

async function request<T>(apiKey: string, path: string, timeoutMs: number): Promise<T> {
  const key = apiKey.trim();
  if (!key) {
    throw new MailvettedError("Add your Mailvetted API key in the extension preferences.", 401, "missing_key");
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "X-Client": `mailvetted-raycast/${CLIENT_VERSION}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new MailvettedError("Mailvetted did not answer in time. Try again in a moment.");
    }
    throw new MailvettedError("Could not reach Mailvetted. Check your internet connection.");
  }
  let body: unknown = undefined;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  if (!response.ok) {
    const err = (body as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new MailvettedError(friendly(response.status, err?.message), response.status, err?.code);
  }
  return body as T;
}

export function verifyEmailWithKey(apiKey: string, email: string): Promise<VerifyResult> {
  return request<VerifyResult>(apiKey, `/verify?email=${encodeURIComponent(email)}`, VERIFY_TIMEOUT_MS);
}

export function fetchAccountWithKey(apiKey: string): Promise<Account> {
  return request<Account>(apiKey, "/account", ACCOUNT_TIMEOUT_MS);
}

/** ev_test_ keys return fixed sample results and are never charged. */
export function isTestKey(apiKey: string): boolean {
  return apiKey.trim().startsWith("ev_test_");
}

/** What a verification cost: unknown results and test keys are free. */
export function creditsSpent(apiKey: string, result: Pick<VerifyResult, "state">): number {
  return isTestKey(apiKey) || result.state === "unknown" ? 0 : 1;
}
