import { PrometheeError, httpError, isOfflineError } from "./errors";

export type FetchLike = typeof fetch;

export interface HttpResult {
  status: number;
  headers: Headers;
  text: string;
  json: unknown;
}

export async function request(fetchImpl: FetchLike, url: string, init?: RequestInit): Promise<HttpResult> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(20_000),
    });
  } catch (error) {
    if (isOfflineError(error)) {
      throw new PrometheeError("offline", "No internet connection");
    }
    const message = error instanceof Error ? error.message : "The request failed.";
    throw new PrometheeError("api", "Promethee could not be reached.", { detail: message });
  }

  const text = await response.text();
  let json: unknown;
  if (text) {
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      json = undefined;
    }
  }
  return { status: response.status, headers: response.headers, text, json };
}

export function assertOk(result: HttpResult, fallback: string): void {
  if (result.status >= 200 && result.status < 300) return;
  const retryAfter = result.headers.get("retry-after") ?? undefined;
  const body = result.text || fallback;
  throw httpError(result.status, body, retryAfter);
}
