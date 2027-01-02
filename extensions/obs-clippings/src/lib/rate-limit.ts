import { Cache } from "@raycast/api";

// Raycast limits the AI requests an extension makes: https://developers.raycast.com/api-reference/ai#rate-limit
const REQUESTS_PER_MINUTE = 10;
const REQUESTS_PER_HOUR = 100;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

// Request times are kept in the cache so the count also covers clippings made earlier, before this launch.
const CACHE_KEY = "raycast-ai-request-times";
const cache = new Cache();

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function requestTimes(now: number): number[] {
  try {
    const stored: unknown = JSON.parse(cache.get(CACHE_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((time): time is number => typeof time === "number" && time > now - HOUR_MS && time <= now);
  } catch {
    return [];
  }
}

/**
 * Resolves when one more Raycast AI request fits within the per-minute limit, and records it.
 * `onWait` is called with the number of seconds before each wait.
 * Throws when the hourly limit is used up, since that wait would be too long to sit through.
 */
export async function waitForRaycastAISlot(onWait?: (seconds: number) => void): Promise<void> {
  for (;;) {
    const now = Date.now();
    const times = requestTimes(now);

    if (times.length >= REQUESTS_PER_HOUR) {
      const minutes = Math.max(1, Math.ceil((times[times.length - REQUESTS_PER_HOUR] + HOUR_MS - now) / MINUTE_MS));
      throw new Error(
        `Raycast AI allows ${REQUESTS_PER_HOUR} requests an hour, and they are used up. ` +
          `Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}, or choose another summary provider.`,
      );
    }

    const lastMinute = times.filter((time) => time > now - MINUTE_MS);
    if (lastMinute.length < REQUESTS_PER_MINUTE) {
      cache.set(CACHE_KEY, JSON.stringify([...times, now]));
      return;
    }

    // Wait until the oldest request of the last minute is a minute old.
    const waitMs = lastMinute[lastMinute.length - REQUESTS_PER_MINUTE] + MINUTE_MS - now + 250;
    onWait?.(Math.ceil(waitMs / 1000));
    await sleep(waitMs);
  }
}
