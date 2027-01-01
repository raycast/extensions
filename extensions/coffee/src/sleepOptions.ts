import { getPreferenceValues, LocalStorage } from "@raycast/api";

export type SleepOption =
  "preventDisplay" | "allowScreenSaver" | "allowDisplaySleepWhenLocked" | "preventSystem" | "preventDisk";
export type SleepOptions = Pick<Preferences, SleepOption | "preventSleepOnAC">;

export async function getSleepOptions(): Promise<SleepOptions> {
  const defaults = getPreferenceValues<Preferences>();
  const overrides = await LocalStorage.allItems<Partial<Record<`sleepOption.${SleepOption}`, boolean>>>();
  const value = (key: SleepOption) => overrides[`sleepOption.${key}`] ?? defaults[key];
  return {
    preventDisplay: value("preventDisplay"),
    allowScreenSaver: value("allowScreenSaver"),
    allowDisplaySleepWhenLocked: value("allowDisplaySleepWhenLocked"),
    preventSystem: value("preventSystem"),
    preventDisk: value("preventDisk"),
    preventSleepOnAC: defaults.preventSleepOnAC,
  };
}

export async function setSleepOption(key: SleepOption, enabled: boolean) {
  const storageKey = `sleepOption.${key}`;
  if (enabled === getPreferenceValues<Preferences>()[key]) await LocalStorage.removeItem(storageKey);
  else await LocalStorage.setItem(storageKey, enabled);
}
