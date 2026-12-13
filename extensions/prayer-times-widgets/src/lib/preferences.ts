import { getCityPreset, getLocalizedCityName } from "./cities";
import type {
  ArabicNumerals,
  AsrSchool,
  CalculationMethodId,
  HijriDayStart,
  Language,
  LocationResolutionResult,
  PrayerSettings,
  RawExtensionPreferences,
  TimeFormat,
  TodayWidgetOrder,
} from "./types";

const VALID_METHODS = new Set<CalculationMethodId>([
  "UmmAlQura",
  "MuslimWorldLeague",
  "Egyptian",
  "Karachi",
  "NorthAmerica",
  "Dubai",
  "Qatar",
  "Kuwait",
  "Singapore",
  "Turkey",
  "Tehran",
  "MoonsightingCommittee",
]);

export function parseOffset(raw: string | undefined): number {
  if (!raw || raw.trim() === "") {
    return 0;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(-30, Math.min(30, parsed));
}

export function parseHijriAdjustment(raw: string | undefined): number {
  if (!raw || raw.trim() === "") {
    return 0;
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  return Math.max(-2, Math.min(2, parsed));
}

function parseCoordinate(raw: string | undefined): number | null {
  if (!raw || raw.trim() === "") {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) {
    return Number.NaN;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function parseSettings(prefs: RawExtensionPreferences): PrayerSettings {
  const methodCandidate = prefs.method as CalculationMethodId | undefined;
  const method: CalculationMethodId =
    methodCandidate && VALID_METHODS.has(methodCandidate) ? methodCandidate : "UmmAlQura";

  const asrSchool: AsrSchool = prefs.asrSchool === "hanafi" ? "hanafi" : "standard";
  const timeFormat: TimeFormat = prefs.timeFormat === "24h" ? "24h" : "12h";
  const language: Language = prefs.language === "ar" ? "ar" : "en";
  const arabicNumerals: ArabicNumerals = prefs.arabicNumerals === "arab" ? "arab" : "latn";
  const fridayJumah = prefs.fridayJumah ?? true;
  const hijriAdjustment = parseHijriAdjustment(prefs.hijriAdjustment);
  const hijriDayStart: HijriDayStart = prefs.hijriDayStart === "midnight" ? "midnight" : "maghrib";

  return {
    method,
    asrSchool,
    timeFormat,
    language,
    arabicNumerals,
    fridayJumah,
    hijriAdjustment,
    hijriDayStart,
    offsets: {
      fajr: parseOffset(prefs.offsetFajr),
      sunrise: parseOffset(prefs.offsetSunrise),
      dhuhr: parseOffset(prefs.offsetDhuhr),
      asr: parseOffset(prefs.offsetAsr),
      maghrib: parseOffset(prefs.offsetMaghrib),
      isha: parseOffset(prefs.offsetIsha),
    },
  };
}

export function resolveLocation(prefs: RawExtensionPreferences, language: Language = "en"): LocationResolutionResult {
  const cityId = prefs.city?.trim() || "none";
  const customLabel = prefs.locationName?.trim() || undefined;

  if (cityId !== "none" && cityId !== "custom") {
    const preset = getCityPreset(cityId);
    if (preset) {
      return {
        status: "ok",
        location: {
          latitude: preset.latitude,
          longitude: preset.longitude,
          displayName: customLabel || getLocalizedCityName(preset, language),
          source: "preset",
          cityId: preset.id,
        },
      };
    }
  }

  const lat = parseCoordinate(prefs.latitude);
  const lng = parseCoordinate(prefs.longitude);

  // If neither coordinate is provided, location is simply unset.
  if (lat === null && lng === null) {
    return { status: "no-location" };
  }

  // If only one is provided or either fails numeric/range validation, report invalid coordinates.
  if (
    lat === null ||
    lng === null ||
    Number.isNaN(lat) ||
    Number.isNaN(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return { status: "invalid-coordinates" };
  }

  return {
    status: "ok",
    location: {
      latitude: lat,
      longitude: lng,
      displayName: customLabel,
      source: "custom",
    },
  };
}

export function parseTodayWidgetOrder(raw: string | undefined): TodayWidgetOrder {
  return raw === "chronological" ? "chronological" : "next-first";
}
