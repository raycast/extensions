import type {
  AppTheme,
  CalendarSystem,
  CardFont,
  ResolvedTheme,
  SeasonKey,
  SeasonalPalette,
} from "./types";

/**
 * Cross-platform font stack covering Windows (Tahoma, Segoe UI) and macOS
 * (Geeza Pro for Persian/Arabic shaping, -apple-system for Latin).
 */
export const SVG_FONT_FAMILY =
  "Tahoma, Segoe UI, Geeza Pro, -apple-system, Arial, sans-serif";

export function resolveCardFontFamily(font: CardFont = "vazir"): string {
  switch (font) {
    case "system":
      return SVG_FONT_FAMILY;
    case "yekan":
      return "B Yekan, Vazirmatn, IRANSansX, IRANSans, Tahoma, Geeza Pro, sans-serif";
    case "nazanin":
      return "B Nazanin, Nazanin, B Mitra, Tahoma, Geeza Pro, serif";
    case "mitra":
      return "B Mitra, Mitra, B Zar, Tahoma, Geeza Pro, serif";
    case "nastaliq":
      return "IranNastaliq, B Nazanin, Tahoma, Geeza Pro, serif";
    case "noto-arabic":
      return "Noto Sans Arabic, Geeza Pro, Segoe UI, Tahoma, sans-serif";
    case "ibm-arabic":
      return "IBM Plex Sans Arabic, Noto Sans Arabic, Geeza Pro, Tahoma, sans-serif";
    case "tajawal":
      return "Tajawal, Cairo, Noto Sans Arabic, Geeza Pro, Tahoma, sans-serif";
    case "arabic":
      return "Cairo, Amiri, Noto Sans Arabic, Geeza Pro, Segoe UI, Tahoma, sans-serif";
    case "vazir":
    default:
      return "Vazirmatn, IRANSansX, IRANSans, B Yekan, Noto Sans Arabic, Tahoma, Geeza Pro, -apple-system, sans-serif";
  }
}

export const SEASONAL_PALETTES: Record<SeasonKey, SeasonalPalette> = {
  spring: {
    key: "spring",
    label: { en: "Spring", fa: "بهار", ar: "الربيع" },
    cardBg: "#f5fcf7",
    cardBorder: "#b7e4c7",
    headerBg: "#166534",
    headerText: "#ffffff",
    weekendHeaderText: "#fecaca",
    titleText: "#14532d",
    subText: "#3f6212",
    cellBg: "#ffffff",
    cellBorder: "#d8f3dc",
    cellText: "#14532d",
    todayBg: "#dcfce7",
    todayBorder: "#16a34a",
    todayText: "#14532d",
    accentHex: "#15803d",
  },
  summer: {
    key: "summer",
    label: { en: "Summer", fa: "تابستان", ar: "الصيف" },
    cardBg: "#fefcf3",
    cardBorder: "#f3d98b",
    headerBg: "#a16207",
    headerText: "#ffffff",
    weekendHeaderText: "#fecaca",
    titleText: "#713f12",
    subText: "#854d0e",
    cellBg: "#ffffff",
    cellBorder: "#fde68a",
    cellText: "#422006",
    todayBg: "#fef3c7",
    todayBorder: "#d97706",
    todayText: "#78350f",
    accentHex: "#ca8a04",
  },
  autumn: {
    key: "autumn",
    label: { en: "Autumn", fa: "پاییز", ar: "الخريف" },
    cardBg: "#fcfaf5",
    cardBorder: "#e9c8aa",
    headerBg: "#9a3412",
    headerText: "#ffffff",
    weekendHeaderText: "#fecaca",
    titleText: "#7c2d12",
    subText: "#9a3412",
    cellBg: "#ffffff",
    cellBorder: "#fed7aa",
    cellText: "#431407",
    todayBg: "#ffedd5",
    todayBorder: "#ea580c",
    todayText: "#7c2d12",
    accentHex: "#c2410c",
  },
  winter: {
    key: "winter",
    label: { en: "Winter", fa: "زمستان", ar: "الشتاء" },
    cardBg: "#f5faff",
    cardBorder: "#bddcf4",
    headerBg: "#075985",
    headerText: "#ffffff",
    weekendHeaderText: "#fecaca",
    titleText: "#0c4a6e",
    subText: "#0369a1",
    cellBg: "#ffffff",
    cellBorder: "#bae6fd",
    cellText: "#0c4a6e",
    todayBg: "#e0f2fe",
    todayBorder: "#0284c7",
    todayText: "#0c4a6e",
    accentHex: "#0284c7",
  },
};

export function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export function resolveEffectiveTheme(
  themePref: AppTheme,
  appearance: "light" | "dark",
): ResolvedTheme {
  if (themePref === "classic") return "classic";
  if (themePref === "light") return "light";
  if (themePref === "dark") return "dark";
  return appearance === "dark" ? "dark" : "light";
}

export function getSeasonKeyForDate(
  primaryCalendar: CalendarSystem,
  month: number,
  sampleDate?: Date,
): SeasonKey {
  if (primaryCalendar === "persian") {
    if (month <= 3) return "spring";
    if (month <= 6) return "summer";
    if (month <= 9) return "autumn";
    return "winter";
  }
  const refMonth =
    sampleDate && !Number.isNaN(sampleDate.getTime())
      ? sampleDate.getUTCMonth() + 1
      : month;
  if (refMonth >= 3 && refMonth <= 5) return "spring";
  if (refMonth >= 6 && refMonth <= 8) return "summer";
  if (refMonth >= 9 && refMonth <= 11) return "autumn";
  return "winter";
}

export function getSeasonalPalette(
  primaryCalendar: CalendarSystem,
  month: number,
  sampleDate?: Date,
): SeasonalPalette {
  return SEASONAL_PALETTES[
    getSeasonKeyForDate(primaryCalendar, month, sampleDate)
  ];
}

/**
 * Generates a maximum-scale 64×64 SVG analog clock filled edge-to-edge so the
 * hands read as large as physically possible inside Raycast's `Widget.Gauges`
 * ring (which already acts as the watch bezel).
 */
export function buildAnalogClockSvg(
  now: Date,
  appearance: "light" | "dark",
  isOff = false,
): string {
  const safe =
    now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const hours = safe.getHours() % 12;
  const minutes = safe.getMinutes();
  const seconds = safe.getSeconds();

  const hourDeg = (hours + minutes / 60) * 30;
  const minuteDeg = (minutes + seconds / 60) * 6;
  const secondDeg = seconds * 6;

  const isDark = appearance === "dark";
  const handMain = isDark ? "#ffffff" : "#0f172a";
  const secondColor = isOff ? "#ef4444" : "#f97316";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <line x1="32" y1="32" x2="32" y2="12" stroke="${handMain}" stroke-width="7.5" stroke-linecap="round" transform="rotate(${hourDeg} 32 32)"/>
  <line x1="32" y1="32" x2="32" y2="3.5" stroke="${handMain}" stroke-width="5.5" stroke-linecap="round" transform="rotate(${minuteDeg} 32 32)"/>
  <line x1="32" y1="32" x2="32" y2="2.5" stroke="${secondColor}" stroke-width="3.2" stroke-linecap="round" transform="rotate(${secondDeg} 32 32)"/>
  <circle cx="32" cy="32" r="4.8" fill="${secondColor}"/>
</svg>`;
  return toSvgDataUri(svg);
}

/**
 * Generates a transparent circular-friendly 64×64 oversized bold day-number
 * glyph for seamless rendering inside a `Widget.Gauges` ring.
 */
export function buildBigDayBadgeSvg(
  dayFormatted: string,
  appearance: "light" | "dark",
  isOff = false,
  isToday = false,
  fontFamily: string = SVG_FONT_FAMILY,
): string {
  const isDark = appearance === "dark";
  const text = isToday
    ? isDark
      ? "#6ee7b7"
      : "#047857"
    : isOff
      ? isDark
        ? "#fca5a5"
        : "#dc2626"
      : isDark
        ? "#f8fafc"
        : "#0f172a";
  const fontSize = dayFormatted.length >= 2 ? 38 : 46;
  const textY = dayFormatted.length >= 2 ? 46 : 48;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <text x="32" y="${textY}" text-anchor="middle" font-family="${fontFamily}" font-size="${fontSize}" font-weight="900" fill="${text}">${escapeXml(dayFormatted)}</text>
</svg>`;
  return toSvgDataUri(svg);
}
