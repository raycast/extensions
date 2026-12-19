import { apiBase, apiErrorMessage, authHeaders } from "./lib";

/** An HTTP error reply from the API (its message says what to fix), as opposed to a network failure. */
export class ApiError extends Error {}

export async function parseApi<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(apiErrorMessage(res.status, body));
  return body as T;
}

/** POST/DELETE with an optional JSON body. */
export async function apiSend<T>(
  apiUrl: string,
  apiToken: string,
  method: "POST" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${apiBase(apiUrl)}${path}`, {
    method,
    headers: { ...authHeaders(apiToken), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return parseApi<T>(res);
}
