import { CountError } from "./platform";

const requestTimeout = 8_000;
const secondaryLimitDelay = 60_000;
const retryTimeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" });

export class RateLimitError extends CountError {
  constructor(readonly retryAt?: number) {
    super(retryAt ? `Rate limit reached. Try again after ${retryTimeFormat.format(retryAt)}.` : "Rate limit reached");
  }
}

function retryTime(headers: Headers, now: number): number | undefined {
  const retryAfter = headers.get("retry-after");
  const reset = headers.get("x-ratelimit-reset");
  const retryAt = retryAfter && (/^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1_000 : Date.parse(retryAfter));
  const resetAt = reset && headers.get("x-ratelimit-remaining") === "0" ? Number(reset) * 1_000 : undefined;
  const futureTimes = [retryAt, resetAt].filter(
    (value): value is number => typeof value === "number" && value > now && Number.isFinite(new Date(value).getTime()),
  );

  return futureTimes.length > 0 ? Math.max(...futureTimes) : undefined;
}

async function isGitHubSecondaryLimit(response: Response): Promise<boolean> {
  const body = (await response.json().catch(() => undefined)) as { message?: unknown } | undefined;
  return typeof body?.message === "string" && /secondary rate limit/i.test(body.message);
}

export async function fetchJson<Response>(url: URL, headers?: Record<string, string>): Promise<Response> {
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(requestTimeout),
  });

  const { status, headers: responseHeaders } = response;
  const details = {
    host: url.hostname,
    status,
    requestId: responseHeaders.get("x-github-request-id") ?? responseHeaders.get("x-request-id"),
    rateLimitRemaining: responseHeaders.get("x-ratelimit-remaining"),
    rateLimitResetUnix: responseHeaders.get("x-ratelimit-reset"),
    retryAfter: responseHeaders.get("retry-after"),
  };

  if (response.ok) {
    console.debug("Count API response", details);
    return response.json() as Promise<Response>;
  }

  console.warn("Count API request failed", details);

  const github = url.hostname === "api.github.com";
  if (
    status === 429 ||
    (status === 403 &&
      (details.rateLimitRemaining === "0" ||
        details.retryAfter !== null ||
        (github && (await isGitHubSecondaryLimit(response)))))
  ) {
    const now = Date.now();
    throw new RateLimitError(retryTime(responseHeaders, now) ?? (github ? now + secondaryLimitDelay : undefined));
  }

  switch (status) {
    case 401:
    case 403:
      throw new CountError("Access denied");
    case 404:
      throw new CountError("Account not found");
    default:
      throw new CountError("Service unavailable");
  }
}
