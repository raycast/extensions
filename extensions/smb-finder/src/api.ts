import { apiBase, apiErrorMessage, authHeaders, badReplyMessage } from "./lib";

/** An HTTP error or malformed reply from the API (its message says what to fix), as opposed to a network failure. */
export class ApiError extends Error {}

/** The reply's body if it's OK and has the shape `check` expects; otherwise an ApiError that says what's wrong. */
export async function parseApi<T>(res: Response, apiUrl: string, check: (body: unknown) => body is T): Promise<T> {
  const text = await res.text();
  let body: unknown;
  let isJson = true;
  try {
    body = JSON.parse(text);
  } catch {
    isJson = false;
  }
  if (!res.ok) throw new ApiError(apiErrorMessage(res.status, isJson ? body : null));
  if (!isJson || !check(body)) {
    throw new ApiError(badReplyMessage(res.url || apiBase(apiUrl), res.status, isJson));
  }
  return body;
}

/** POST/DELETE with an optional JSON body. */
export async function apiSend<T>(
  apiUrl: string,
  apiToken: string,
  method: "POST" | "DELETE",
  path: string,
  check: (body: unknown) => body is T,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${apiBase(apiUrl)}${path}`, {
    method,
    headers: { ...authHeaders(apiToken), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return parseApi(res, apiUrl, check);
}
