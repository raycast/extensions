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

const cache = new Cache();

type DayReading = { time: number; mgdl: number; trend: string };
type CachedDay = {
  fetchedAt: number;
  readings: DayReading[];
  waitUntil?: number;
  waitReason?: string;
};

async function readShare(sessionId: string): Promise<GlucoseData[]> {
  const { isNorthAmerica } = getPreferenceValues<Preferences>();
  const { data } = await axios.post(
    isNorthAmerica ? usDexcomDataURL : dexcomDataURL,
    { sessionId, minutes: DAY_MINUTES, maxCount: DAY_READINGS },
  );
  return data;
}

// Fetches the whole day from Dexcom Share, signing in again only if the session has expired.
async function fetchDay(): Promise<DayReading[]> {
  const { accountName, password, isNorthAmerica } =
    getPreferenceValues<Preferences>();
  const signIn = () => signInToShare(accountName, password, isNorthAmerica);
  const saved = await LocalStorage.getItem<string>(
    sessionKey(accountName, isNorthAmerica),
  );
  let raw: GlucoseData[];
  try {
    raw = await readShare(saved ?? (await signIn()));
  } catch (error) {
    if (!saved || !SESSION_ERRORS.includes(shareCode(error) ?? "")) throw error;
    raw = await readShare(await signIn());
  }
  return raw
    .map((r) => ({
      time: parseInt(r.WT.match(/\d+/)?.[0] ?? "0", 10),
      mgdl: r.Value,
      trend: TREND_ARROWS[String(r.Trend)] ?? "",
    }))
    .sort((a, b) => a.time - b.time);
}

// The day's readings, from the cache unless a new reading is due.
async function loadDay(): Promise<DayReading[]> {
  const { accountName, password, isNorthAmerica } =
    getPreferenceValues<Preferences>();
  const account = `${isNorthAmerica ? "us" : "ous"}:${accountName}`;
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

  try {
    const readings = await fetchDay();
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
  }
}

// The last `minutes` of readings, oldest first, in mg/dL or mmol/L.
export async function fetchHistory(
  minutes: number,
  mmol: boolean,
): Promise<Reading[]> {
  const since = Date.now() - minutes * MINUTE_MS;
  return (await loadDay())
    .filter((r) => r.time >= since)
    .map((r) => ({
      time: r.time,
      value: toUnit(r.mgdl, mmol),
      trend: r.trend,
    }));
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
