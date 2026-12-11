// Shared by both widgets: reading history from Dexcom Share, units, thresholds and formatting.
import { Cache, LocalStorage, getPreferenceValues } from "@raycast/api";
import axios from "axios";
import { createHash } from "crypto";
import { sessionKey, signInToShare } from "../api/auth";
import { dexcomDataURL, usDexcomDataURL } from "../constants";
import { GlucoseData } from "../types";

export type Reading = { time: number; value: number; trend: string };

export const MINUTE_MS = 60_000;

// Older than this, the reading is shown as stale.
const STALE_MINUTES = 15;
export const STALE_MS = STALE_MINUTES * MINUTE_MS;

// Glucose levels used across the widgets, in mg/dL. Use toUnit() to get them in the unit being shown.
export const MGDL = {
  sensorMin: 40, // Dexcom shows LOW below this
  sensorMax: 400, // and HIGH above this
  chartStep: 300, // middle step for the chart's top, between the high threshold and 400
  defaultLow: 70,
  defaultHigh: 180,
  chartMinSpan: 40, // the chart's top always stays at least this far above its bottom
};

// Plain arrows, which sit better next to the number than the list's emoji.
// Dexcom Share has sent the trend both as a name and as a number.
const TREND_ARROWS: Record<string, string> = {
  DoubleUp: "↑↑",
  SingleUp: "↑",
  FortyFiveUp: "↗",
  Flat: "→",
  FortyFiveDown: "↘",
  SingleDown: "↓",
  DoubleDown: "↓↓",
  "1": "↑↑",
  "2": "↑",
  "3": "↗",
  "4": "→",
  "5": "↘",
  "6": "↓",
  "7": "↓↓",
};

// Dexcom Share keeps a day of readings and gets a new one about every five minutes.
const DAY_MINUTES = 1440;
const DAY_READINGS = 288;
const READING_INTERVAL_MS = 5 * MINUTE_MS;
// Dexcom Share answers 429 when asked too often. Both widgets share one cached copy of the day's readings and
// only ask again once a new reading is due, at most once a minute, and wait a while after being turned away.
const MIN_FETCH_GAP_MS = MINUTE_MS;
const RATE_LIMIT_WAIT_MS = 5 * MINUTE_MS;
// Session errors mean signing in again will help; anything else, it won't.
const SESSION_ERRORS = ["SessionIdNotFound", "SessionNotValid"];
// Dexcom locks an account after repeated failed sign-ins. After it rejects the account name or password, the
// widgets don't sign in again until one of them changes in settings, and after a lockout they wait it out.
const CREDENTIAL_ERRORS = [
  "AccountPasswordInvalid",
  "AccountNotFound",
  "SSO_AuthenticatePasswordInvalid",
  "SSO_AuthenticateAccountNotFound",
];
const LOCKOUT_ERRORS = ["SSO_AuthenticateMaxAttemptsExceeed"];
const LOCKOUT_WAIT_MS = 30 * MINUTE_MS;
// While one widget run asks Dexcom, the others wait for its answer instead of asking too. A run that never
// finishes stops holding the others back after this long.
const FETCH_LEASE_MS = 30_000;
const FETCH_POLL_MS = 500;
// Two runs can both find no fetch under way; after each claims it, whichever wrote last holds it.
const CLAIM_SETTLE_MS = 100;

const cache = new Cache();

// The fetch under way in this run, per account, so a second call shares it.
const inFlight = new Map<string, Promise<DayReading[]>>();

type DayReading = { time: number; mgdl: number; trend: string };
type CachedDay = {
  fetchedAt: number;
  readings: DayReading[];
  waitUntil?: number;
  waitReason?: string;
};

async function readShare(
  sessionId: string,
  isNorthAmerica: boolean,
): Promise<GlucoseData[]> {
  const { data } = await axios.post(
    isNorthAmerica ? usDexcomDataURL : dexcomDataURL,
    { sessionId, minutes: DAY_MINUTES, maxCount: DAY_READINGS },
  );
  return data;
}

// Fetches the whole day from Dexcom Share, signing in again only if the session has expired.
async function fetchDay(
  accountName: string,
  isNorthAmerica: boolean,
): Promise<DayReading[]> {
  const { password } = getPreferenceValues<Preferences>();
  const signIn = () => signInToShare(accountName, password, isNorthAmerica);
  const saved = await LocalStorage.getItem<string>(
    sessionKey(accountName, isNorthAmerica),
  );
  let raw: GlucoseData[];
  try {
    raw = await readShare(saved ?? (await signIn()), isNorthAmerica);
  } catch (error) {
    if (!saved || !SESSION_ERRORS.includes(shareCode(error) ?? "")) throw error;
    raw = await readShare(await signIn(), isNorthAmerica);
  }
  return raw
    .map((r) => ({
      time: parseInt(r.WT.match(/\d+/)?.[0] ?? "0", 10),
      mgdl: r.Value,
      trend: TREND_ARROWS[String(r.Trend)] ?? "",
    }))
    .sort((a, b) => a.time - b.time);
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

function leaseExpired(lease: string | undefined): boolean {
  return !lease || Number(lease.split(":")[0]) <= Date.now();
}

// Claims the next fetch for an account across widget runs, or returns undefined if another run holds it.
async function claimFetch(account: string): Promise<string | undefined> {
  const key = `fetching:${account}`;
  if (!leaseExpired(await LocalStorage.getItem<string>(key))) return undefined;
  const lease = `${Date.now() + FETCH_LEASE_MS}:${Math.random()}`;
  await LocalStorage.setItem(key, lease);
  await sleep(CLAIM_SETTLE_MS);
  return (await LocalStorage.getItem<string>(key)) === lease
    ? lease
    : undefined;
}

async function releaseFetch(account: string, lease: string) {
  const key = `fetching:${account}`;
  if ((await LocalStorage.getItem<string>(key)) === lease) {
    await LocalStorage.removeItem(key);
  }
}

// Waits until the run holding an account's fetch finishes, or its lease runs out.
async function fetchFinished(account: string) {
  const key = `fetching:${account}`;
  while (!leaseExpired(await LocalStorage.getItem<string>(key))) {
    await sleep(FETCH_POLL_MS);
  }
}

// The day's readings for an account, sharing a fetch already under way in this run.
function loadDay(
  accountName: string,
  isNorthAmerica: boolean,
): Promise<DayReading[]> {
  const account = `${isNorthAmerica ? "us" : "ous"}:${accountName}`;
  const pending = inFlight.get(account);
  if (pending) return pending;
  const load = loadAccountDay(accountName, isNorthAmerica, account).finally(
    () => inFlight.delete(account),
  );
  inFlight.set(account, load);
  return load;
}

// The day's readings, from the cache unless a new reading is due.
async function loadAccountDay(
  accountName: string,
  isNorthAmerica: boolean,
  account: string,
  waited = false,
): Promise<DayReading[]> {
  const { password } = getPreferenceValues<Preferences>();
  const key = `day:${account}`;
  const rejectedKey = `rejected:${account}`;
  // Only a hash of the settings is kept, to notice when they change.
  const credentials = createHash("sha256")
    .update(`${accountName}\n${password}`)
    .digest("hex");
  const stored = cache.get(key);
  const day: CachedDay | undefined = stored ? JSON.parse(stored) : undefined;
  const now = Date.now();

  if (cache.get(rejectedKey) === credentials) {
    throw new Error(
      "Dexcom rejected the account name or password. Update them in the extension's settings.",
    );
  }
  if (day?.waitUntil && now < day.waitUntil) {
    const minutes = Math.ceil((day.waitUntil - now) / MINUTE_MS);
    throw new Error(`${day.waitReason}, trying again in ${minutes}m`);
  }
  const latest = day?.readings[day.readings.length - 1];
  const nextDue = latest ? latest.time + READING_INTERVAL_MS : 0;
  if (day && now < Math.max(day.fetchedAt + MIN_FETCH_GAP_MS, nextDue)) {
    return day.readings;
  }

  // Keeps the readings already shown, and asks Dexcom nothing more until the wait is over.
  const wait = (ms: number, reason: string) => {
    cache.set(
      key,
      JSON.stringify({
        fetchedAt: day?.fetchedAt ?? 0,
        readings: day?.readings ?? [],
        waitUntil: now + ms,
        waitReason: reason,
      }),
    );
    return new Error(
      `${reason}, trying again in ${Math.ceil(ms / MINUTE_MS)}m`,
    );
  };

  // Another widget run is already asking Dexcom: use its answer once it lands. If its lease ran out without
  // one, this run asks itself rather than waiting again.
  const lease = await claimFetch(account);
  if (!lease && !waited) {
    await fetchFinished(account);
    return loadAccountDay(accountName, isNorthAmerica, account, true);
  }
  // Another run may have finished a fetch between reading the cache above and claiming this one. Start over
  // with what it saved, rather than asking Dexcom again.
  if (lease && cache.get(key) !== stored) {
    await releaseFetch(account, lease);
    return loadAccountDay(accountName, isNorthAmerica, account, waited);
  }

  try {
    const readings = await fetchDay(accountName, isNorthAmerica);
    cache.set(key, JSON.stringify({ fetchedAt: now, readings }));
    cache.remove(rejectedKey);
    return readings;
  } catch (error) {
    const code = shareCode(error);
    if (code && CREDENTIAL_ERRORS.includes(code)) {
      cache.set(rejectedKey, credentials);
      throw new Error(
        "Dexcom rejected the account name or password. Update them in the extension's settings.",
      );
    }
    if (code && LOCKOUT_ERRORS.includes(code)) {
      throw wait(
        LOCKOUT_WAIT_MS,
        "Dexcom has locked sign-in for too many attempts",
      );
    }
    if (axios.isAxiosError(error) && error.response?.status === 429) {
      throw wait(RATE_LIMIT_WAIT_MS, "Dexcom is limiting requests");
    }
    if (
      error instanceof Error &&
      error.message === "Dexcom didn't return a session"
    ) {
      throw wait(RATE_LIMIT_WAIT_MS, "Dexcom didn't return a session");
    }
    throw shareError(error);
  } finally {
    if (lease) await releaseFetch(account, lease);
  }
}

// The day of an account's readings Dexcom Share keeps, oldest first, in mg/dL or mmol/L. All of it, so the latest
// reading still shows, marked stale, however long the sensor has been quiet. The account and region are
// arguments so each account's readings are cached apart, and one account's are never shown for another.
export async function fetchHistory(
  accountName: string,
  isNorthAmerica: boolean,
  mmol: boolean,
): Promise<Reading[]> {
  return (await loadDay(accountName, isNorthAmerica)).map((r) => ({
    time: r.time,
    value: toUnit(r.mgdl, mmol),
    trend: r.trend,
  }));
}

// A title and explanation for a failed sign-in or fetch, for the list command's error view.
export function describeShareError(error: unknown): {
  title: string;
  description: string;
} {
  const code = shareCode(error);
  if (code && CREDENTIAL_ERRORS.includes(code))
    return {
      title: "Dexcom rejected your sign-in",
      description:
        "Check the account name, password and region in the extension's settings.",
    };
  if (code && LOCKOUT_ERRORS.includes(code))
    return {
      title: "Dexcom has locked sign-in",
      description:
        "Too many failed attempts. Wait about 30 minutes, then check your settings and try again.",
    };
  if (axios.isAxiosError(error) && error.response?.status === 429)
    return {
      title: "Dexcom is limiting requests",
      description: "Try again in a few minutes.",
    };
  if (axios.isAxiosError(error) && !error.response)
    return {
      title: "Couldn't reach Dexcom",
      description: "Check your internet connection and try again.",
    };
  return {
    title: "Couldn't load glucose readings",
    description: shareError(error).message,
  };
}

// Whether signing in again could fix the error: the saved session expired or Dexcom no longer knows it.
export function isSessionError(error: unknown): boolean {
  return SESSION_ERRORS.includes(shareCode(error) ?? "");
}

function shareCode(error: unknown): string | undefined {
  return axios.isAxiosError(error) ? error.response?.data?.Code : undefined;
}

// A short message for the widget, from what Dexcom Share sent back.
function shareError(error: unknown): Error {
  if (axios.isAxiosError(error)) {
    const code = shareCode(error);
    if (code) return new Error(`Dexcom Share: ${code}`);
    return new Error(error.message);
  }
  return error instanceof Error ? error : new Error(String(error));
}

export function formatReading(r: Reading): string {
  return `${r.value}${r.trend ? ` ${r.trend}` : ""}`;
}

export function ago(ms: number): string {
  const min = Math.round(ms / MINUTE_MS);
  if (min < 1) return "now";
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ${min % 60}m ago`;
}

// Why a reading is marked stale, for its tooltip; undefined when it isn't.
export function staleReason(
  error: Error | undefined,
  stale: boolean,
): string | undefined {
  if (error) return `Last refresh failed: ${error.message}`;
  if (stale) return `No new reading for over ${STALE_MINUTES} minutes`;
  return undefined;
}

// mg/dL ÷ 18 = mmol/L.
// Dexcom reports 40–400 mg/dL, which is 2.2–22.2 mmol/L, so no sensible threshold falls near 30 in either unit.
// That lets a threshold typed in either unit keep working when the unit setting changes.
const MGDL_PER_MMOL = 18;
const UNIT_SPLIT = 30;

// A mg/dL level in the unit being shown: unchanged for mg/dL, or mmol/L to one decimal place.
export function toUnit(mgdl: number, mmol: boolean): number {
  return mmol ? Math.round((mgdl / MGDL_PER_MMOL) * 10) / 10 : mgdl;
}

// A low or high threshold setting as a number in the unit being shown, typed in either unit.
export function threshold(
  text: string | undefined,
  fallbackMgdl: number,
  mmol: boolean,
): number {
  const parsed = parseFloat(text ?? "");
  const value = Number.isFinite(parsed) ? parsed : fallbackMgdl;
  if (mmol && value > UNIT_SPLIT) return toUnit(value, true);
  if (!mmol && value <= UNIT_SPLIT) return Math.round(value * MGDL_PER_MMOL);
  return value;
}
