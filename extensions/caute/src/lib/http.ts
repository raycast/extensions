/**
 * Requests to Caute's public API (https://getcaute.com/developers), with patience for a connection that drops or a
 * server that is busy. A request is sent again exactly as it was, its Idempotency-Key included, so a retried save
 * never makes a second card. Nothing here knows about Raycast, so it can be tested on its own.
 */

export const API = "https://api.getcaute.com";
export const APP = "https://app.getcaute.com";

export interface TokenSource {
  token(): Promise<string>;
  /** After a 401: another token to try, or "" when the person has to sign in again. */
  rejected(refused: string): Promise<string>;
}

/** What went wrong, in words to show a person. */
export class CauteError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

export interface Request {
  method?: "GET" | "POST";
  json?: unknown;
  form?: () => FormData;
  key?: string;
  signal?: AbortSignal;
}

export interface Options {
  tokens: TokenSource;
  api?: string;
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
}

const BUSY = new Set([429, 502, 503, 504]);
const ATTEMPTS = 4;

export type Caute = <T>(path: string, request?: Request) => Promise<T>;

export function caute(options: Options): Caute {
  const send = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  return async <T>(path: string, request: Request = {}): Promise<T> => {
    let token = await options.tokens.token();
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "User-Agent": "caute-raycast" };
      if (request.json !== undefined) headers["Content-Type"] = "application/json";
      if (request.key) headers["Idempotency-Key"] = request.key;
      let response: Response;
      try {
        response = await send(`${options.api ?? API}${path}`, {
          method: request.method ?? "GET",
          headers,
          body: request.form ? request.form() : request.json === undefined ? undefined : JSON.stringify(request.json),
          // What is being saved goes to Caute and nowhere it might be sent on to.
          redirect: "error",
          signal: request.signal,
        });
      } catch (error) {
        if (request.signal?.aborted) throw error;
        if (attempt + 1 >= ATTEMPTS) throw new CauteError("Can't reach Caute. Check your connection and try again.");
        await sleep(500 * 2 ** attempt);
        continue;
      }
      if (response.status === 401 && !refreshed) {
        refreshed = true;
        token = await options.tokens.rejected(token);
        if (token) continue;
      }
      // 409 with Retry-After: this same save is still being made.
      const after = Number(response.headers.get("retry-after"));
      const busy = BUSY.has(response.status) || (response.status === 409 && after > 0);
      if (busy && attempt + 1 < ATTEMPTS) {
        await sleep(after > 0 ? Math.min(after, 30) * 1000 : 500 * 2 ** attempt);
        continue;
      }
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw refusal(response.status, body);
      return body as T;
    }
  };
}

/** Caute's refusal in its own words: every error has a `title`, and often a `detail`, written to be shown. */
export function refusal(status: number, body: unknown): CauteError {
  const problem = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = typeof problem.code === "string" ? problem.code : null;
  if (status === 401) return new CauteError("Caute signed Raycast out. Run the command again to sign in.", 401, code);
  if (code === "insufficient_scope") {
    return new CauteError(
      "Raycast isn't allowed to do that in Caute. Sign out in the extension's settings, then sign in again.",
      status,
      code,
    );
  }
  const said = [problem.title, problem.detail].filter((s) => typeof s === "string" && s).join(" ");
  return new CauteError(said || `Caute couldn't do that (${status}).`, status, code);
}
