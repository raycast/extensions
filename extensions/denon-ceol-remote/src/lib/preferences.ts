export interface RawControlPreferences {
  host?: string;
  port?: string;
  timeoutMs?: string;
  maxSetVolume?: string;
}

export interface ControlPreferences {
  host: string;
  port: number;
  timeoutMs: number;
  maxSetVolume: number;
}

function parseIntegerPreference(
  name: string,
  value: string | undefined,
  defaultValue: number,
): number {
  const effectiveValue = value?.trim() ? value.trim() : String(defaultValue);

  if (!/^\d+$/.test(effectiveValue)) {
    throw new Error(`${name} must be a decimal whole number`);
  }

  const parsed = Number(effectiveValue);

  if (!Number.isInteger(parsed)) {
    throw new Error(`${name} must be a number`);
  }

  return parsed;
}

export function parseControlPreferences(
  raw: RawControlPreferences,
): ControlPreferences {
  const host = raw.host?.trim();

  if (!host) {
    throw new Error("Set the Denon CEOL receiver host in Raycast preferences");
  }

  const port = parseIntegerPreference("Port", raw.port, 23);
  const timeoutMs = parseIntegerPreference("Timeout", raw.timeoutMs, 1500);
  const maxSetVolume = parseIntegerPreference(
    "Maximum Volume",
    raw.maxSetVolume,
    25,
  );

  if (port < 1 || port > 65535) {
    throw new Error("Port must be between 1 and 65535");
  }

  if (timeoutMs < 250 || timeoutMs > 10000) {
    throw new Error("Timeout must be between 250 and 10000 milliseconds");
  }

  if (maxSetVolume < 0 || maxSetVolume > 60) {
    throw new Error("Maximum Volume must be between 0 and 60");
  }

  return { host, port, timeoutMs, maxSetVolume };
}

export async function getControlPreferences(): Promise<ControlPreferences> {
  const { getPreferenceValues } = await import("@raycast/api");
  return parseControlPreferences(getPreferenceValues<RawControlPreferences>());
}
