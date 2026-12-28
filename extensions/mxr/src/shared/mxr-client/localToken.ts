/** Default TCP port for the local mxr HTTP bridge. */
export const DEFAULT_BRIDGE_PORT = 42829;
/** Default loopback base URL for the local mxr HTTP bridge. */
export const DEFAULT_BRIDGE_URL = `http://127.0.0.1:${DEFAULT_BRIDGE_PORT}`;

/** Fetch credentials mode forwarded on bridge requests and SSE streams. */
export type BridgeCredentials = "omit" | "same-origin" | "include";

/** Options for {@link fetchLocalToken}. */
export interface FetchLocalTokenOptions {
  fetch?: typeof globalThis.fetch | undefined;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  credentials?: BridgeCredentials | undefined;
}

/** Requests the bridge bearer token via the same-machine loopback handshake (`GET /api/v1/auth/local-token`). */
export async function fetchLocalToken(
  baseUrl: string = DEFAULT_BRIDGE_URL,
  options: FetchLocalTokenOptions = {},
): Promise<string | undefined> {
  options.signal?.throwIfAborted();
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const base = baseUrl.replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs;
  const timeoutSignal = timeoutMs !== undefined && timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;
  const signal =
    options.signal && timeoutSignal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : (options.signal ?? timeoutSignal);

  try {
    const response = await fetchImpl(`${base}/api/v1/auth/local-token`, {
      method: "GET",
      headers: { accept: "application/json" },
      signal,
      credentials: options.credentials,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return undefined;
    }
    const body = (await response.json()) as { token?: unknown };
    if (typeof body?.token !== "string") return undefined;
    const trimmed = body.token.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  } catch (error) {
    if (options.signal?.aborted) {
      throw options.signal.reason ?? error;
    }
    return undefined;
  }
}
