import { execFile } from "node:child_process";
import { promisify } from "node:util";

import type { HourCycle } from "./time";

export type TimeFormat = ExtensionPreferences["timeFormat"];

export type ClockSettings = { locale?: string; hourCycle: HourCycle };

const execFileAsync = promisify(execFile);

async function readGlobalDefault(key: string) {
  try {
    const { stdout } = await execFileAsync("defaults", ["read", "-g", key]);
    return stdout.trim();
  } catch {
    return undefined;
  }
}

function toLanguageTag(appleLocale: string | undefined) {
  if (!appleLocale) {
    return undefined;
  }
  try {
    return Intl.getCanonicalLocales(appleLocale.split("@")[0].replace(/_/g, "-"))[0];
  } catch {
    return undefined;
  }
}

async function readSystemHourCycle(locale: string | undefined): Promise<HourCycle> {
  const [force24, force12] = await Promise.all([
    readGlobalDefault("AppleICUForce24HourTime"),
    readGlobalDefault("AppleICUForce12HourTime"),
  ]);
  if (force24 === "1") {
    return "h23";
  }
  if (force12 === "1") {
    return "h12";
  }
  const localeHourCycle = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hourCycle;
  return localeHourCycle === "h23" || localeHourCycle === "h24" ? "h23" : "h12";
}

async function resolveHourCycle(timeFormat: TimeFormat, locale: string | undefined): Promise<HourCycle> {
  switch (timeFormat) {
    case "12h":
      return "h12";
    case "24h":
      return "h23";
    case "system":
      return readSystemHourCycle(locale);
    default: {
      const unhandled: never = timeFormat;
      throw new Error(`Unknown time format: ${unhandled}`);
    }
  }
}

export async function loadClockSettings(timeFormat: TimeFormat): Promise<ClockSettings> {
  const locale = toLanguageTag(await readGlobalDefault("AppleLocale"));
  return { locale, hourCycle: await resolveHourCycle(timeFormat, locale) };
}
