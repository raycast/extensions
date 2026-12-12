import { Cache, getPreferenceValues, LocalStorage } from "@raycast/api";

// Legacy: tokens used to be written to the plain-file Cache; purge any leftovers.
const legacyCache = new Cache();
const TOKEN_KEY = "garmin-access-token";
// Garmin access tokens last 24h; renew a little early.
const TOKEN_TTL_MS = 23 * 60 * 60 * 1000;

export class GarminError extends Error {
  constructor(
    message: string,
    readonly kind: "no-key" | "auth" | "api",
  ) {
    super(message);
  }
}

function baseUrl(region: string | undefined) {
  return `https://personal.connectapi.garmin.${region === "cn" ? "cn" : "com"}`;
}

async function requestToken(apiKey: string, base: string): Promise<string> {
  const res = await fetch(`${base}/personalapitoken-service/personal-api/personal-api-key/token`, {
    method: "POST",
    headers: { Authorization: `ApiKey ${apiKey}` },
  });
  if (res.status === 401 || res.status === 403) {
    throw new GarminError("Garmin rejected your API key. It may be wrong, expired or deleted.", "auth");
  }
  if (!res.ok) throw new GarminError(`Token request failed (${res.status})`, "api");

  const text = (await res.text()).trim();
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    const token = json.access_token ?? json.accessToken ?? json.token;
    if (typeof token === "string" && token) return token;
    throw new GarminError("Garmin returned an unexpected token response.", "api");
  } catch (e) {
    if (e instanceof GarminError) throw e;
    // Some deployments might return the bare token.
    if (text && !text.includes(" ")) return text;
    throw new GarminError("Garmin returned an unexpected token response.", "api");
  }
}

async function getToken(forceRefresh = false): Promise<{ token: string; base: string }> {
  const { apiKey, region } = getPreferenceValues<Preferences>();
  if (!apiKey?.trim()) throw new GarminError("Add your Garmin API key in the widget settings.", "no-key");
  const base = baseUrl(region);
  const cacheKey = `${TOKEN_KEY}:${region ?? "com"}:${apiKey.slice(-8)}`;

  legacyCache.remove(cacheKey);

  if (!forceRefresh) {
    const hit = await LocalStorage.getItem<string>(cacheKey);
    if (hit) {
      const { token, at } = JSON.parse(hit) as { token: string; at: number };
      if (Date.now() - at < TOKEN_TTL_MS) return { token, base };
    }
  }
  const token = await requestToken(apiKey.trim(), base);
  await LocalStorage.setItem(cacheKey, JSON.stringify({ token, at: Date.now() }));
  return { token, base };
}

export async function garminGet<T>(path: string, query?: Record<string, string>, retry = true): Promise<T> {
  const { token, base } = await getToken(!retry);
  const qs = query ? `?${new URLSearchParams(query).toString()}` : "";
  const res = await fetch(`${base}${path}${qs}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401 && retry) return garminGet<T>(path, query, false);
  if (res.status === 401 || res.status === 403) throw new GarminError("Garmin denied access to this data.", "auth");
  if (!res.ok) throw new GarminError(`Garmin API error (${res.status})`, "api");
  return (await res.json()) as T;
}

/** yyyy-MM-dd in the user's local calendar. */
export function isoDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

// ---- Typed endpoints (shapes from the Garmin Connect Personal API OpenAPI spec) ----

export type StepsDay = { calendarDate: string; totalSteps: number; stepGoal: number };
export type StressDay = { calendarDate: string; values: Record<string, number> };
export type SleepDay = {
  calendarDate: string;
  sleepTimeSeconds?: number;
  deepSleepSeconds?: number;
  lightSleepSeconds?: number;
  remSleepSeconds?: number;
  awakeSleepSeconds?: number;
  sleepScores?: Record<string, { value?: number; qualifierKey?: string }>;
};
export type DailySummaryV2 = {
  calendarDate: string;
  heartRate?: { minValue?: number; maxValue?: number; restingValue?: number };
  stress?: { avgLevel?: number };
  bodyBattery?: { latestValue?: number };
};

export const getSteps = (start: string, end: string) =>
  garminGet<StepsDay[]>(`/usersummary-service/stats/steps/daily/${start}/${end}`);
export const getStress = (start: string, end: string) =>
  garminGet<StressDay[]>(`/usersummary-service/stats/stress/daily/${start}/${end}`);
export const getSleep = (start: string, end: string) =>
  garminGet<SleepDay[]>("/sleep-service/sleep/dailySleepSummariesByDate", { startDate: start, endDate: end });
export const getSummaries = (start: string, end: string) =>
  garminGet<{ data: DailySummaryV2[] }>("/usersummary-service/v2/dailysummaries", {
    startDate: start,
    endDate: end,
  }).then((r) => r.data ?? []);

/** Overall sleep score (0-100) if Garmin provides one. Component scores are not substituted. */
export function sleepScore(d: SleepDay | undefined): number | undefined {
  const s = d?.sleepScores;
  if (!s) return undefined;
  return s.overall?.value ?? s.overallScore?.value;
}

export const hours = (seconds: number | undefined) => (seconds ?? 0) / 3600;
export const fmtDuration = (seconds: number | undefined) => {
  const m = Math.round((seconds ?? 0) / 60);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};
