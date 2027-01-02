import { getPreferenceValues } from "@raycast/api";
import {
  AirTouchError,
  Limits,
  normalizeDriverId,
  type AirTouchConfig,
  type DriverId,
} from "@oscartbeaumont/airtouch";

function parseIntegerPreference(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
  name: string,
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new AirTouchError(
      `${name} must be an integer from ${min} to ${max} (got "${raw}"). Check the AirTouch extension preferences.`,
    );
  }
  return value;
}

function parseDefaultAcId(raw: string | undefined): number {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") return 0;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0 || value >= Limits.MAX_ACS) {
    throw new AirTouchError(
      `Default AC Unit ID must be an integer from 0 to ${Limits.MAX_ACS - 1} (got "${raw}"). Check the AirTouch extension preferences.`,
    );
  }
  return value;
}

export function configFromPreferences(
  preferences: Preferences,
): AirTouchConfig {
  const rawHost = preferences.host?.trim();
  const rawPort = preferences.port?.trim();
  const port =
    rawPort && rawPort.length > 0
      ? parseIntegerPreference(rawPort, 0, 1, 65535, "Port")
      : undefined;
  const timeoutMs = parseIntegerPreference(
    preferences.timeoutMs,
    2000,
    100,
    30000,
    "Status timeout",
  );
  const verifyTimeoutMs = parseIntegerPreference(
    preferences.verifyTimeoutMs,
    1500,
    100,
    10000,
    "Verification timeout",
  );
  let driver: DriverId | undefined;
  try {
    driver = normalizeDriverId(preferences.driver);
  } catch (error) {
    throw new AirTouchError(
      error instanceof Error
        ? `${error.message} Check the AirTouch extension preferences.`
        : String(error),
    );
  }
  return {
    host: rawHost && rawHost.length > 0 ? rawHost : undefined,
    port,
    driver,
    timeoutMs,
    verifyTimeoutMs,
    setpointFallback: { min: Limits.SETPOINT_MIN, max: Limits.SETPOINT_MAX },
  };
}

export function getConfig(): AirTouchConfig {
  const preferences = getPreferenceValues<Preferences>();
  parseDefaultAcId(preferences.acId);
  return configFromPreferences(preferences);
}

export function getDefaultAcId(): number {
  const preferences = getPreferenceValues<Preferences>();
  return parseDefaultAcId(preferences.acId);
}

/** Stable cache key for the configured console, without validating numeric fields. */
export function getConfigKey(): string {
  const preferences = getPreferenceValues<Preferences>();
  const host = preferences.host?.trim() || "auto";
  const port = preferences.port?.trim() || "default";
  const driver = preferences.driver?.trim() || "auto";
  return `${driver}:${host}:${port}`;
}
