import type { CalculationMethodId, Language, PrayerKey } from "./types";

const PRAYER_NAMES_EN: Record<PrayerKey, string> = {
  fajr: "Fajr",
  sunrise: "Sunrise",
  dhuhr: "Dhuhr",
  asr: "Asr",
  maghrib: "Maghrib",
  isha: "Isha",
};

const PRAYER_NAMES_AR: Record<PrayerKey, string> = {
  fajr: "الفجر",
  sunrise: "الشروق",
  dhuhr: "الظهر",
  asr: "العصر",
  maghrib: "المغرب",
  isha: "العشاء",
};

const METHOD_NAMES_EN: Record<CalculationMethodId, string> = {
  UmmAlQura: "Umm al-Qura",
  MuslimWorldLeague: "Muslim World League",
  Egyptian: "Egyptian Authority",
  Karachi: "Karachi",
  NorthAmerica: "ISNA (North America)",
  Dubai: "Dubai",
  Qatar: "Qatar",
  Kuwait: "Kuwait",
  Singapore: "Singapore",
  Turkey: "Turkey (Diyanet)",
  Tehran: "Tehran",
  MoonsightingCommittee: "Moonsighting Committee",
};

const METHOD_NAMES_AR: Record<CalculationMethodId, string> = {
  UmmAlQura: "أم القرى",
  MuslimWorldLeague: "رابطة العالم الإسلامي",
  Egyptian: "الهيئة المصرية",
  Karachi: "كراتشي",
  NorthAmerica: "أمريكا الشمالية (ISNA)",
  Dubai: "دبي",
  Qatar: "قطر",
  Kuwait: "الكويت",
  Singapore: "سنغافورة",
  Turkey: "تركيا",
  Tehran: "طهران",
  MoonsightingCommittee: "لجنة رؤية الهلال",
};

export interface CopyStrings {
  noLocationTitle: string;
  noLocationSubtitle: string;
  invalidCoordsTitle: string;
  invalidCoordsSubtitle: string;
  calcErrorTitle: string;
  calcErrorSubtitle: string;
  tomorrowPrefix: string;
  untilPrefix: string;
  sincePrefix: string;
  openTodayTimes: string;
  openQibla: string;
  openPreferences: string;
  copyTime: string;
  copySchedule: string;
  copyHijriDate: string;
  copyFullDate: string;
  copyBearing: string;
  openInMaps: string;
  retry: string;
  todaySection: string;
  tomorrowSection: string;
  sunnahSection: string;
  middleOfNight: string;
  lastThirdOfNight: string;
  nextTag: string;
  passedTag: string;
  qiblaBearing: string;
  qiblaDirection: string;
  distanceToKaaba: string;
  locationLabel: string;
  coordinatesLabel: string;
  methodLabel: string;
  ramadanRuleNote: string;
  kmUnit: string;
  miUnit: string;
  atKaabaNote: string;
}

const STRINGS_EN: CopyStrings = {
  noLocationTitle: "Set your location",
  noLocationSubtitle: "Choose a city in preferences",
  invalidCoordsTitle: "Set your location",
  invalidCoordsSubtitle: "Check latitude and longitude",
  calcErrorTitle: "Couldn't calculate times",
  calcErrorSubtitle: "Press ↵ to retry",
  tomorrowPrefix: "Tomorrow",
  untilPrefix: "Until",
  sincePrefix: "Since",
  openTodayTimes: "Open Today's Prayer Times",
  openQibla: "Open Qibla Direction",
  openPreferences: "Open Preferences",
  copyTime: "Copy Time",
  copySchedule: "Copy Today's Schedule",
  copyHijriDate: "Copy Hijri Date",
  copyFullDate: "Copy Full Date",
  copyBearing: "Copy Qibla Bearing",
  openInMaps: "Open Kaaba in Maps",
  retry: "Retry",
  todaySection: "Today",
  tomorrowSection: "Tomorrow",
  sunnahSection: "Sunnah Times",
  middleOfNight: "Middle of the Night",
  lastThirdOfNight: "Last Third of the Night",
  nextTag: "Next",
  passedTag: "Passed",
  qiblaBearing: "Bearing",
  qiblaDirection: "Direction",
  distanceToKaaba: "Distance to Kaaba",
  locationLabel: "Location",
  coordinatesLabel: "Coordinates",
  methodLabel: "Calculation Method",
  ramadanRuleNote: "Ramadan (Isha +120m)",
  kmUnit: "km",
  miUnit: "mi",
  atKaabaNote: "You are at Al-Masjid al-Haram",
};

const STRINGS_AR: CopyStrings = {
  noLocationTitle: "حدد موقعك",
  noLocationSubtitle: "اختر مدينة من الإعدادات",
  invalidCoordsTitle: "حدد موقعك",
  invalidCoordsSubtitle: "تحقق من خط العرض والطول",
  calcErrorTitle: "تعذر حساب الأوقات",
  calcErrorSubtitle: "اضغط ↵ لإعادة المحاولة",
  tomorrowPrefix: "غداً",
  untilPrefix: "حتى",
  sincePrefix: "منذ",
  openTodayTimes: "فتح أوقات الصلاة اليوم",
  openQibla: "فتح اتجاه القبلة",
  openPreferences: "فتح الإعدادات",
  copyTime: "نسخ الوقت",
  copySchedule: "نسخ جدول اليوم",
  copyHijriDate: "نسخ التاريخ الهجري",
  copyFullDate: "نسخ التاريخ الكامل",
  copyBearing: "نسخ زاوية القبلة",
  openInMaps: "فتح الكعبة في الخرائط",
  retry: "إعادة المحاولة",
  todaySection: "اليوم",
  tomorrowSection: "غداً",
  sunnahSection: "أوقات الليل",
  middleOfNight: "منتصف الليل",
  lastThirdOfNight: "الثلث الأخير من الليل",
  nextTag: "القادمة",
  passedTag: "مضت",
  qiblaBearing: "زاوية القبلة",
  qiblaDirection: "الاتجاه",
  distanceToKaaba: "المسافة إلى الكعبة",
  locationLabel: "الموقع",
  coordinatesLabel: "الإحداثيات",
  methodLabel: "طريقة الحساب",
  ramadanRuleNote: "رمضان (العشاء +120 د)",
  kmUnit: "كم",
  miUnit: "ميل",
  atKaabaNote: "أنت في المسجد الحرام",
};

export function getStrings(language: Language): CopyStrings {
  return language === "ar" ? STRINGS_AR : STRINGS_EN;
}

export function getPrayerName(
  key: PrayerKey,
  language: Language,
  options?: { date?: Date; fridayJumah?: boolean },
): string {
  const isFriday = options?.date ? options.date.getDay() === 5 : false;
  if (key === "dhuhr" && options?.fridayJumah && isFriday) {
    return language === "ar" ? "الجمعة" : "Jumu'ah";
  }
  return language === "ar" ? PRAYER_NAMES_AR[key] : PRAYER_NAMES_EN[key];
}

export function getMethodDisplayName(method: CalculationMethodId, language: Language): string {
  return language === "ar" ? METHOD_NAMES_AR[method] : METHOD_NAMES_EN[method];
}

export function getUntilLabel(prayerName: string, language: Language): string {
  const strings = getStrings(language);
  return `${strings.untilPrefix} ${prayerName}`;
}

export function getSinceLabel(prayerName: string, language: Language): string {
  const strings = getStrings(language);
  return `${strings.sincePrefix} ${prayerName}`;
}
