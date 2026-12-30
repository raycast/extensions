import { environment, LocalStorage } from "@raycast/api";
import { withAuthStorageLock } from "./auth-lock";

const MAX_DELAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_MS = 60_000;

// RFC 9110 §5.6.7. Normalize the two obsolete HTTP-date formats to IMF-fixdate.
// Round-trip through UTC to reject impossible dates and permissive JS parses.
function httpDate(value: string, now: number): number {
  const rfc850 =
    /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), (\d{2})-([A-Z][a-z]{2})-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(
      value,
    );
  const asctime =
    /^([A-Z][a-z]{2}) ([A-Z][a-z]{2}) ( \d|\d{2}) (\d{2}:\d{2}:\d{2}) (\d{4})$/.exec(
      value,
    );
  if (rfc850) {
    const [, weekday, day, month, shortYear, time] = rfc850;
    const latestYear = new Date(now).getUTCFullYear() + 50;
    const year = latestYear - ((latestYear - Number(shortYear)) % 100);
    value = `${weekday.slice(0, 3)}, ${day} ${month} ${year} ${time} GMT`;
  } else if (asctime) {
    const [, weekday, month, day, time, year] = asctime;
    value = `${weekday}, ${day.replace(" ", "0")} ${month} ${year} ${time} GMT`;
  }
  if (
    !/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(
      value,
    )
  )
    return NaN;
  const date = new Date(value);
  return date.toUTCString() === value ? date.getTime() : NaN;
}

function retryAfterDeadline(header: string | null, now: number): number {
  const value = header?.trim() ?? "";
  const until = /^\d+$/.test(value)
    ? now + Number(value) * 1000
    : httpDate(value, now);
  // A zero delay or elapsed HTTP-date permits another explicit attempt.
  // Never persist an implausibly long lockout for a one-minute firewall window.
  return Number.isFinite(until) && until <= now + MAX_DELAY_MS
    ? Math.max(now, until)
    : now + FALLBACK_MS;
}

function retryKey(issuer: string) {
  return `jumpseat-discovery-retry:${issuer}`;
}

export async function discoveryCooldown(
  issuer: string,
): Promise<number | undefined> {
  const until = await LocalStorage.getItem<number>(retryKey(issuer));
  const now = Date.now();
  // Older versions could store dates years in the future for malformed headers.
  return typeof until === "number" && until > now && until <= now + MAX_DELAY_MS
    ? until
    : undefined;
}

export async function recordDiscoveryCooldown(
  issuer: string,
  header: string | null,
): Promise<number> {
  const until = retryAfterDeadline(header, Date.now());
  // Multiple commands may have started discovery before any received a 429.
  // Serialize only the storage update, never the network request.
  return withAuthStorageLock(environment.supportPath, async () => {
    const current = await discoveryCooldown(issuer);
    if (current !== undefined && current >= until) return current;
    await LocalStorage.setItem(retryKey(issuer), until);
    return until;
  });
}
