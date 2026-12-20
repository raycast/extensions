import { getPreferenceValues } from "@raycast/api";

export interface ZonedTimeParts {
  hours: number;
  minutes: number;
  seconds: number;
  ms: number;
}

interface ResolvedZone {
  timeZone: string | undefined;
  invalidOverride: string | undefined;
}

interface ResolvedGmtZone {
  timeZone: string;
  invalidZone: string | undefined;
}

interface CachedClockPreferences {
  readAtMs: number;
  key: string;
  primaryZone: ResolvedZone;
  showGmtHand: boolean;
  gmtZone: ResolvedGmtZone;
}

/** Avoid hammering preferences on the 200ms clock tick; re-check often enough for live overrides. */
const PREFERENCE_CACHE_MS = 2000;

const validTimeZoneCache = new Map<string, boolean>();
let preferenceCache: CachedClockPreferences | undefined;

function isValidTimeZone(tz: string): boolean {
  const cached = validTimeZoneCache.get(tz);
  if (cached !== undefined) return cached;

  let valid: boolean;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    valid = true;
  } catch {
    valid = false;
  }
  validTimeZoneCache.set(tz, valid);
  return valid;
}

function resolveFromOverride(trimmed: string): ResolvedZone {
  if (!trimmed) return { timeZone: undefined, invalidOverride: undefined };

  return isValidTimeZone(trimmed)
    ? { timeZone: trimmed, invalidOverride: undefined }
    : { timeZone: undefined, invalidOverride: trimmed };
}

function resolveGmtFromInput(trimmed: string): ResolvedGmtZone {
  if (!trimmed) return { timeZone: "UTC", invalidZone: undefined };

  return isValidTimeZone(trimmed)
    ? { timeZone: trimmed, invalidZone: undefined }
    : { timeZone: "UTC", invalidZone: trimmed };
}

function getClockPreferences(): CachedClockPreferences {
  const now = Date.now();
  if (preferenceCache && now - preferenceCache.readAtMs < PREFERENCE_CACHE_MS) {
    return preferenceCache;
  }

  const prefs = getPreferenceValues<Preferences>();
  const overrideInput = prefs.timezoneOverride?.trim() ?? "";
  const showGmtHand = Boolean(prefs.showGmtHand);
  const gmtInput = prefs.gmtTimezone?.trim() ?? "";
  const key = `${overrideInput}\0${showGmtHand ? "1" : "0"}\0${gmtInput}`;

  if (preferenceCache && preferenceCache.key === key) {
    preferenceCache = { ...preferenceCache, readAtMs: now };
    return preferenceCache;
  }

  preferenceCache = {
    readAtMs: now,
    key,
    primaryZone: resolveFromOverride(overrideInput),
    showGmtHand,
    gmtZone: resolveGmtFromInput(gmtInput),
  };
  return preferenceCache;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? "system";
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatterCache.set(key, formatter);
  }
  return formatter;
}

export function getTimePartsForZone(atomicMs: number, timeZone: string | undefined): ZonedTimeParts {
  const parts = getFormatter(timeZone).formatToParts(new Date(atomicMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  return {
    hours: get("hour") % 24,
    minutes: get("minute"),
    seconds: get("second"),
    ms: ((atomicMs % 1000) + 1000) % 1000,
  };
}

/** Wall-clock time parts for the active timezone: the configured override, or the Mac's current system timezone. */
export function getZonedTimeParts(atomicMs: number): ZonedTimeParts {
  return getTimePartsForZone(atomicMs, getClockPreferences().primaryZone.timeZone);
}

/** Whether the 24-hour GMT hand and inner 24-hour dial scale should be shown on the analog clock. */
export function isGmtHandEnabled(): boolean {
  return getClockPreferences().showGmtHand;
}

/** Wall-clock time parts for the GMT hand timezone (configured IANA zone or UTC fallback). */
export function getGmtTimeParts(atomicMs: number): ZonedTimeParts {
  return getTimePartsForZone(atomicMs, getClockPreferences().gmtZone.timeZone);
}

/** Human-readable label for metadata panels: the IANA zone in effect, or a warning if the override is invalid. */
export function getActiveTimeZoneLabel(): string {
  const { timeZone, invalidOverride } = getClockPreferences().primaryZone;
  if (invalidOverride) return `Invalid override "${invalidOverride}" — using system`;
  return timeZone ?? `${Intl.DateTimeFormat().resolvedOptions().timeZone} (system)`;
}

/** Human-readable label for the GMT hand timezone, falling back to UTC if invalid. */
export function getGmtTimeZoneLabel(): string {
  const { timeZone, invalidZone } = getClockPreferences().gmtZone;
  if (invalidZone) return `Invalid timezone "${invalidZone}" — using UTC`;
  return timeZone;
}
