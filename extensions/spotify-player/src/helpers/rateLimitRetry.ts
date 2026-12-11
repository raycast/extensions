type FetchFn = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

// Global rate limit state shared across all requests.
// When one request hits 429, all subsequent requests wait until the window expires
// instead of each independently hitting the limit and retrying.
let rateLimitedUntil = 0;

export function clearRateLimitForTests() {
  rateLimitedUntil = 0;
}

function abortError() {
  const error = new Error("The request was aborted");
  error.name = "AbortError";
  return error;
}

function wait(ms: number, signal?: AbortSignal | null) {
  if (signal?.aborted) return Promise.reject(abortError());
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function withRateLimitRetry(fetchFn: FetchFn): FetchFn {
  return async (url, init) => {
    // If we're globally rate limited, wait before even trying. An aborted caller does not send.
    const waitMs = rateLimitedUntil - Date.now();
    if (waitMs > 0) await wait(waitMs, init?.signal);

    const response = await fetchFn(url, init);

    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      const waitSeconds = retryAfter ? parseInt(retryAfter, 10) : 1;
      const retryMs = (Number.isNaN(waitSeconds) ? 1 : waitSeconds) * 1000;

      // Set global rate limit so other concurrent requests also wait
      rateLimitedUntil = Date.now() + retryMs;
      await wait(retryMs, init?.signal);

      // Retry once after honouring the Retry-After window
      return fetchFn(url, init);
    }

    return response;
  };
}
