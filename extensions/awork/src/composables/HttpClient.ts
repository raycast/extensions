const DEFAULT_REQUEST_TIMEOUT_MS = 20000;

export const fetchWithTimeout = (
  url: string | URL,
  options: RequestInit = {},
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<Response> => {
  // fetch resolves at the headers. Keep the deadline active while the caller reads the body.
  const timeout = AbortSignal.timeout(timeoutMs);
  return fetch(url, {
    ...options,
    signal: options.signal ? AbortSignal.any([timeout, options.signal]) : timeout,
  });
};
