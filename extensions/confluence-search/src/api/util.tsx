import fetch from "cross-fetch";
import { refreshTokenIfRequired, rejectToken } from "./oauth";

export async function get(url: RequestInfo, signal?: AbortSignal) {
  const request = (accessToken: string) =>
    fetch(url, {
      method: "GET",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
    });

  let token = await refreshTokenIfRequired();
  let response = await request(token);
  if (response.status === 401) {
    signal?.throwIfAborted();
    token = await refreshTokenIfRequired(token);
    response = await request(token);
    if (response.status === 401) return rejectToken(token);
  }

  if (!response.ok) {
    throw new Error(response.statusText || `Confluence request failed (HTTP ${response.status})`);
  }

  return response.json();
}
