type Fetch = (url: string | URL, init?: RequestInit) => Promise<Response>;

/**
 * Wrap `fetch` so that requests refreshing the same token share one exchange.
 *
 * A list loads several things at once, so an expired sign-in has all of them
 * refreshing together. Sunsama accepts each refresh token once: without this the
 * first request wins and the rest are refused.
 */
export function shareRefresh(send: Fetch) {
  const inFlight = new Map<string, Promise<Response>>();
  let refused: string | undefined;

  const wrapped: Fetch = async (url, init) => {
    const body = init?.body;
    const token =
      body instanceof URLSearchParams &&
      body.get("grant_type") === "refresh_token"
        ? body.get("refresh_token")
        : null;
    if (!token) return send(url, init);

    let exchange = inFlight.get(token);
    if (!exchange) {
      exchange = send(url, init).finally(() => inFlight.delete(token));
      inFlight.set(token, exchange);
    }
    const response = await exchange;
    if (!response.ok) refused = token;
    // Each caller reads the body, which can only be done once per copy.
    return response.clone();
  };

  return {
    fetch: wrapped,
    /** The last refresh token the server turned down. */
    refusedToken: () => refused,
  };
}
