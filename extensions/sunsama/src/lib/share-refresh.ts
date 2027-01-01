type Fetch = (url: string | URL, init?: RequestInit) => Promise<Response>;

/** Errors that say to try again later, or that the app has to register anew. */
const PASSING = ["server_error", "temporarily_unavailable", "slow_down"];
const REGISTRATION = ["invalid_client", "unauthorized_client"];

/**
 * Reword a failed refresh so the MCP SDK handles it. It only recovers from a
 * few error names, and any other would fail on every try with no way to sign in
 * again. Only 400 and 401 turn a token down. Anything else, such as a 404 when
 * the server's addresses couldn't be looked up, leaves the sign-in alone.
 */
async function reword(
  response: Response,
): Promise<{ response: Response; refused: boolean }> {
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => undefined);
  const error = String((body as { error?: unknown } | undefined)?.error);
  const refused =
    [400, 401].includes(response.status) && !PASSING.includes(error);
  if (!refused) return { response: new Response("", { status: 503 }), refused };
  if (REGISTRATION.includes(error)) return { response, refused };
  return {
    response: Response.json({ error: "invalid_grant" }, { status: 400 }),
    refused,
  };
}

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
      exchange = send(url, init)
        .then(async (reply) => {
          if (reply.ok) return reply;
          const { response, refused: turnedDown } = await reword(reply);
          if (turnedDown) refused = token;
          return response;
        })
        .finally(() => inFlight.delete(token));
      inFlight.set(token, exchange);
    }
    const response = await exchange;
    // Each caller reads the body, which can only be done once per copy.
    return response.clone();
  };

  return {
    fetch: wrapped,
    /** The last refresh token the server turned down. */
    refusedToken: () => refused,
  };
}
