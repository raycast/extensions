import { getPreferenceValues } from "@raycast/api";
import {
  AirTouchError,
  Limits,
  normalizeDriverId,
  type AirTouchConfig,
  type DriverId,
} from "@oscartbeaumont/airtouch";

interface RawPreferences {
  host?: string;
  port?: string;
  driver?: string;
  acId?: string;
  timeoutMs?: string;
  verifyTimeoutMs?: string;
}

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

export function configFromPreferences(
  preferences: RawPreferences,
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
  return configFromPreferences(getPreferenceValues<RawPreferences>());
}

export function getDefaultAcId(): number {
  const preferences = getPreferenceValues<RawPreferences>();
  const parsed = Number(preferences.acId?.trim() || "0");
  if (!Number.isInteger(parsed) || parsed < 0 || parsed >= Limits.MAX_ACS)
    return 0;
  return parsed;
}

/** Stable cache key for the configured console, without validating numeric fields. */
export function getConfigKey(): string {
  const preferences = getPreferenceValues<RawPreferences>();
  const host = preferences.host?.trim() || "auto";
  const port = preferences.port?.trim() || "default";
  const driver = preferences.driver?.trim() || "auto";
  return `${driver}:${host}:${port}`;
}
