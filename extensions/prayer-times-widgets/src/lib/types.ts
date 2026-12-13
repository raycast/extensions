export type PrayerKey = "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha";

export type ObligatoryPrayerKey = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";

export const ALL_PRAYER_KEYS: readonly PrayerKey[] = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;

export const OBLIGATORY_PRAYER_KEYS: readonly ObligatoryPrayerKey[] = [
  "fajr",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
] as const;

export type CalculationMethodId =
  | "UmmAlQura"
  | "MuslimWorldLeague"
  | "Egyptian"
  | "Karachi"
  | "NorthAmerica"
  | "Dubai"
  | "Qatar"
  | "Kuwait"
  | "Singapore"
  | "Turkey"
  | "Tehran"
  | "MoonsightingCommittee";

export type AsrSchool = "standard" | "hanafi";
export type TimeFormat = "12h" | "24h";
export type Language = "en" | "ar";
export type ArabicNumerals = "latn" | "arab";
export type HijriDayStart = "maghrib" | "midnight";
export type TodayWidgetOrder = "next-first" | "chronological";

export interface PrayerOffsets {
  fajr: number;
  sunrise: number;
  dhuhr: number;
  asr: number;
  maghrib: number;
  isha: number;
}

export interface PrayerSettings {
  method: CalculationMethodId;
  asrSchool: AsrSchool;
  timeFormat: TimeFormat;
  language: Language;
  arabicNumerals: ArabicNumerals;
  fridayJumah: boolean;
  hijriAdjustment: number;
  hijriDayStart: HijriDayStart;
  offsets: PrayerOffsets;
}

export interface RawExtensionPreferences {
  city?: string;
  latitude?: string;
  longitude?: string;
  locationName?: string;
  method?: string;
  asrSchool?: string;
  timeFormat?: string;
  language?: string;
  arabicNumerals?: string;
  fridayJumah?: boolean;
  hijriAdjustment?: string;
  hijriDayStart?: string;
  offsetFajr?: string;
  offsetSunrise?: string;
  offsetDhuhr?: string;
  offsetAsr?: string;
  offsetMaghrib?: string;
  offsetIsha?: string;
}

export interface ResolvedLocation {
  latitude: number;
  longitude: number;
  displayName?: string;
  source: "preset" | "custom";
  cityId?: string;
}

export type LocationResolutionResult =
  { status: "ok"; location: ResolvedLocation } | { status: "no-location" } | { status: "invalid-coordinates" };

export interface SunnahTimesData {
  middleOfTheNight: Date | null;
  lastThirdOfTheNight: Date | null;
}

export interface DayPrayerTimes {
  dateKey: string;
  date: Date;
  times: Record<PrayerKey, Date | null>;
  isRamadan: boolean;
  sunnah: SunnahTimesData;
}

export interface NextPrayerInfo {
  key: ObligatoryPrayerKey;
  time: Date;
  date: Date;
  isTomorrow: boolean;
  previousPrayerKey: ObligatoryPrayerKey | null;
  previousPrayerTime: Date | null;
  previousPrayerDate: Date | null;
  intervalDurationMs: number | null;
  elapsedMs: number | null;
  remainingMs: number;
  fraction: number;
}

export interface DaylightProgress {
  maghribTime: Date;
  remainingMs: number;
  fraction: number;
}

export interface PrayerScheduleSnapshot {
  now: Date;
  yesterday: DayPrayerTimes;
  today: DayPrayerTimes;
  tomorrow: DayPrayerTimes;
  nextPrayer: NextPrayerInfo | null;
  daylightProgress: DaylightProgress | null;
}

export type PrayerRowState = "passed" | "next" | "upcoming";

export interface TodayPrayerRow {
  key: PrayerKey;
  time: Date | null;
  date: Date;
  state: PrayerRowState;
  remainingMs: number | null;
  isTomorrowSchedule: boolean;
}

export interface CacheAdapter {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
}
