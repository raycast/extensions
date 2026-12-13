const DEFAULT_TIMEOUT_MS = 12_000;
const USER_AGENT = "Raycast-NepalForex/1.0 (+https://www.raycast.com)";

export class SourceError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "SourceError";
  }
}

/** `fetch` with a timeout, a browser-like User-Agent and a readable error on non-2xx responses. */
export async function request(url: string, init: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: { "User-Agent": USER_AGENT, ...init.headers },
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new SourceError(timedOut ? "Request timed out." : "Network request failed. Check your connection.", {
      cause: error,
    });
  }
  if (!response.ok) {
    throw new SourceError(`Server responded with ${response.status} ${response.statusText}`.trim());
  }
  return response;
}

/** Parses a rate string like `"147.58"` or `"1,474.76"`; returns `NaN` for empty or invalid input. */
export function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return NaN;
  const cleaned = value.replace(/,/g, "").trim();
  return cleaned ? Number(cleaned) : NaN;
}

export function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** Rates are published on Nepal's calendar, so "today" is always computed in Asia/Kathmandu (UTC+5:45, no DST). */
const NEPAL_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** `YYYY-MM-DD` for the given instant, in Nepal time. */
export function nepalDate(date: Date = new Date()): string {
  return NEPAL_DATE.format(date);
}

/** Nepal-time `YYYY-MM-DD` dates from today going back `count` days: `[today, yesterday, …]`. */
export function recentNepalDates(count: number, from: Date = new Date()): string[] {
  const DAY_MS = 86_400_000;
  return Array.from({ length: count }, (_, i) => nepalDate(new Date(from.getTime() - i * DAY_MS)));
}

/**
 * How far back to look for the latest published rates. Banks don't publish on Saturdays (Nepal's weekend) or
 * public holidays, and Dashain/Tihar closures can run past a week, so two weeks always reaches a working day.
 */
export const LOOKBACK_DAYS = 14;
