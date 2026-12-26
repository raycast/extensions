import {
  List,
  Grid,
  Detail,
  ActionPanel,
  Action,
  Icon,
  Color,
  LocalStorage,
  environment,
  showToast,
  Toast,
  Clipboard,
  getPreferenceValues,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { useState, useMemo, useEffect, type ReactNode } from "react";
import {
  AppLanguage,
  AppTheme,
  CalendarSlot,
  CalendarSystem,
  CardFont,
  CountryCode,
  FirstDayOfWeek,
  HolidayEvent,
  MultiCalendarCell,
  MultiCalendarMonthData,
  NumeralStyle,
  ResolvedTheme,
  WeekendPreset,
  buildCopyFormatVariants,
  escapeXml,
  formatDigitsWithStyle,
  generateMultiCalendarMonth,
  getCalendarMonthBounds,
  getCalendarLabel,
  getLocalTodayUtcNoon,
  getUiStrings,
  isWeekendJsDay,
  resolveCardFontFamily,
  resolveEffectiveTheme,
  resolvePrimaryYearMonth,
  sanitizeCalendarSlot,
  sanitizeCalendarSystem,
  sanitizeCardFont,
  sanitizeCountryCode,
  sanitizeFirstDayOfWeek,
  sanitizeHijriOffset,
  sanitizeLanguage,
  sanitizeNumeralStyle,
  sanitizeTheme,
  sanitizeWeekendPreset,
  toSvgDataUri,
} from "./utils/date";
import {
  holidayYearsForWindow,
  rollingHolidayYears,
  supportsHolidaySync,
  syncHolidayYears,
  useHolidaySync,
} from "./utils/holiday-cache";

type CalendarViewMode = "table" | "season" | "grid" | "split" | "list";
type CalendarViewPref = "remember" | CalendarViewMode;

const CALENDAR_VIEW_STORAGE_KEY = "calendar-command-view-mode-v1";

interface Preferences {
  language?: AppLanguage;
  numeralStyle?: NumeralStyle;
  theme?: AppTheme;
  cardFont?: CardFont;
  primaryCalendar?: CalendarSystem;
  secondaryCalendar?: CalendarSlot;
  tertiaryCalendar?: CalendarSlot;
  firstDayOfWeek?: FirstDayOfWeek;
  weekendDays?: WeekendPreset;
  hijriOffset?: string;
  holidayCountry?: CountryCode;
  enableOnlineHolidaySync?: boolean;
  defaultCalendarView?: CalendarViewPref;
}

function arrangeWeeksForDisplay(
  cells: MultiCalendarCell[],
  isRtl: boolean,
): MultiCalendarCell[] {
  const ordered: MultiCalendarCell[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    const row = cells.slice(i, i + 7);
    ordered.push(...(isRtl ? [...row].reverse() : row));
  }
  return ordered;
}

interface CollectedOccasion {
  firstDay: number;
  dayLabel: string;
  title: string;
  isHoliday: boolean;
  fullText: string;
}

function collectMonthOccasions(
  month: MultiCalendarMonthData,
): CollectedOccasion[] {
  const grouped = new Map<
    string,
    { title: string; isHoliday: boolean; days: number[] }
  >();
  for (const day of month.days) {
    for (const event of day.holidays) {
      const key = `${event.isHoliday}:${event.title}`;
      const group = grouped.get(key) ?? {
        title: event.title,
        isHoliday: event.isHoliday,
        days: [],
      };
      if (!group.days.includes(day.primaryDay)) group.days.push(day.primaryDay);
      grouped.set(key, group);
    }
  }
  const digits = (day: number) =>
    formatDigitsWithStyle(
      day,
      month.numeralStyle,
      month.language,
      month.primaryCalendar,
    );
  const sep = month.language === "en" ? ", " : "، ";
  return [...grouped.values()]
    .map(({ title, isHoliday, days }) => {
      const sorted = [...days].sort((a, b) => a - b);
      const consecutive = sorted.every(
        (day, index) => day === sorted[0] + index,
      );
      const dayLabel =
        sorted.length > 1 && consecutive
          ? `${digits(sorted[0])}–${digits(sorted[sorted.length - 1])}`
          : sorted.map(digits).join(sep);
      return {
        firstDay: sorted[0],
        dayLabel,
        title,
        isHoliday,
        fullText: `${dayLabel} ${title}`,
      };
    })
    .sort((a, b) => {
      if (a.firstDay !== b.firstDay) return a.firstDay - b.firstDay;
      if (a.isHoliday !== b.isHoliday) return a.isHoliday ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
}

function monthEventLines(month: MultiCalendarMonthData, compact: boolean) {
  const occasions = collectMonthOccasions(month);
  const digits = (day: number) =>
    formatDigitsWithStyle(
      day,
      month.numeralStyle,
      month.language,
      month.primaryCalendar,
    );
  const entries = occasions.map(({ fullText, isHoliday }) => ({
    text: fullText.length > 64 ? `${fullText.slice(0, 63)}…` : fullText,
    isHoliday,
  }));
  type Entry = (typeof entries)[number];
  const wrap = (items: Entry[]): Entry[][] => {
    const lines: Entry[][] = [];
    let line: Entry[] = [];
    let width = 0;
    for (const entry of items) {
      if (line.length && width + entry.text.length + 3 > 78) {
        lines.push(line);
        line = [];
        width = 0;
      }
      line.push(entry);
      width += entry.text.length + 3;
    }
    if (line.length) lines.push(line);
    return lines;
  };
  const holidayLines = wrap(entries.filter((entry) => entry.isHoliday));
  const observanceLines = wrap(entries.filter((entry) => !entry.isHoliday));
  const moreLabel =
    month.language === "fa"
      ? "مناسبت دیگر"
      : month.language === "ar"
        ? "مناسبات أخرى"
        : "more events";

  if (compact) {
    const visibleObservances = observanceLines.slice(0, 1);
    const hiddenCount = observanceLines
      .slice(visibleObservances.length)
      .flat().length;
    if (hiddenCount) {
      visibleObservances.push([
        { text: `+${digits(hiddenCount)} ${moreLabel}`, isHoliday: false },
      ]);
    }
    return [...holidayLines, ...visibleObservances];
  }

  // Strictly cap the monthly card footer to 3 lines so the SVG always fits on one screen.
  const maxTotalLines = 3;
  const maxObsSlots = Math.max(0, maxTotalLines - holidayLines.length);
  const allObsCount = observanceLines.flat().length;
  if (maxObsSlots === 0) {
    if (allObsCount > 0 && holidayLines.length > 0) {
      const last = holidayLines[holidayLines.length - 1];
      last.push({
        text: `+${digits(allObsCount)} ${moreLabel}`,
        isHoliday: false,
      });
    }
    return holidayLines.slice(0, maxTotalLines);
  }

  if (observanceLines.length <= maxObsSlots) {
    return [...holidayLines, ...observanceLines];
  }

  const visibleObservances = observanceLines.slice(
    0,
    Math.max(0, maxObsSlots - 1),
  );
  const hiddenCount = observanceLines
    .slice(visibleObservances.length)
    .flat().length;
  visibleObservances.push([
    { text: `+${digits(hiddenCount)} ${moreLabel}`, isHoliday: false },
  ]);
  return [...holidayLines, ...visibleObservances];
}

function buildMultiCalendarCardSvg(
  monthData: MultiCalendarMonthData,
  resolvedTheme: ResolvedTheme,
  weekendDays: WeekendPreset,
  compact: boolean,
  fontFamily: string,
  isActiveQuarterMonth = false,
): string {
  const isClassic = resolvedTheme === "classic";
  const isLight = resolvedTheme === "light" || isClassic;
  const isRtl = monthData.isRtl;
  const headers = isRtl
    ? [...monthData.weekdayHeaders].reverse()
    : monthData.weekdayHeaders;
  const cells = arrangeWeeksForDisplay(monthData.gridCells, isRtl);
  const rows = Math.ceil(cells.length / 7);
  const sp = monthData.seasonPalette;

  // Compact width (604px) prevents Friday edge clipping even when Raycast Actions/Sidebar opens
  const padX = 14;
  const colW = 78;
  const colGap = 5;
  const gridW = colW * 7 + colGap * 6; // 576px
  const totalW = gridW + padX * 2; // 604px

  const topCardY = 2;
  const headerAreaH = 44;
  const weekBarY = topCardY + headerAreaH;
  const weekBarH = 24;
  const gridStartY = weekBarY + weekBarH + 4.5;
  const isSixRow = rows >= 6;
  const rowGap = isSixRow ? 3 : 4;
  const rowH = isSixRow ? 31 : 37;
  const gridH = rows * (rowH + rowGap) - rowGap;
  const eventLines = monthEventLines(monthData, compact);
  const footerH = eventLines.length ? eventLines.length * 14.5 + 7 : 0;
  const totalH = gridStartY + gridH + footerH + 6;

  const surfaceBg = isClassic ? sp.cardBg : isLight ? "#fcfbf7" : "#12151f";
  const cardBorder = isActiveQuarterMonth
    ? "#f59e0b"
    : isClassic
      ? sp.cardBorder
      : isLight
        ? "#e5dfd3"
        : "#283044";
  const cardBorderW = isActiveQuarterMonth ? "2" : "1.5";
  const titleColor = isClassic ? sp.titleText : isLight ? "#18181b" : "#f8fafc";
  const subColor = isClassic ? sp.subText : isLight ? "#52525b" : "#94a3b8";
  const weekBarBg = isClassic ? sp.headerBg : isLight ? "#1e293b" : "#3730a3";
  const weekBarText = "#ffffff";
  const weekBarWeekendText = "#fecaca";

  const spanParts = [monthData.secondarySpan, monthData.tertiarySpan].filter(
    Boolean,
  );
  const spanLine = spanParts.join("  •  ");
  const daysWord =
    monthData.language === "en"
      ? "days"
      : monthData.language === "ar"
        ? "يوماً"
        : "روز";
  const sideText = `${formatDigitsWithStyle(monthData.totalDays, monthData.numeralStyle, monthData.language, monthData.primaryCalendar)} ${daysWord}`;

  // Fixed SVG clipping bug: LTR right-edge label uses text-anchor="end" at totalW - 20
  const sideAlignX = isRtl ? 20 : totalW - 20;
  const sideAnchor = "end";
  const sideDir = isRtl ? 'direction="rtl"' : 'direction="ltr"';
  const centerX = totalW / 2;
  const titleDir = isRtl ? 'direction="rtl"' : 'direction="ltr"';

  const titleSvg = `
    <text x="${sideAlignX}" y="${topCardY + 19}" text-anchor="${sideAnchor}" ${sideDir} font-family="${fontFamily}" font-size="10.5" font-weight="600" fill="${subColor}">${escapeXml(sideText)}</text>
    <text x="${centerX}" y="${topCardY + 19}" text-anchor="middle" ${titleDir} font-family="${fontFamily}" font-size="17.5" font-weight="800" fill="${titleColor}">${escapeXml(`${monthData.monthName} ${monthData.yearFormatted}`)}</text>
    ${spanLine ? `<text x="${centerX}" y="${topCardY + 35}" text-anchor="middle" ${titleDir} font-family="${fontFamily}" font-size="10" font-weight="600" fill="${subColor}">${escapeXml(spanLine)}</text>` : ""}
  `;

  const weekBarSvg = `
    <rect x="${padX}" y="${weekBarY}" width="${gridW}" height="${weekBarH}" rx="7" fill="${weekBarBg}"/>
    ${headers
      .map((h, colIdx) => {
        const cx = padX + colIdx * (colW + colGap) + colW / 2;
        const isOffCol = isWeekendJsDay(h.jsDay, weekendDays);
        const labelColor = isOffCol ? weekBarWeekendText : weekBarText;
        return `
          <text x="${cx}" y="${weekBarY + 15.5}" text-anchor="middle" font-family="${fontFamily}" font-size="10" font-weight="700" fill="${labelColor}">${escapeXml(h.label)}</text>
        `;
      })
      .join("")}
  `;

  const cellsSvg = cells
    .map((c, idx) => {
      const r = Math.floor(idx / 7);
      const col = idx % 7;
      const x = padX + col * (colW + colGap);
      const y = gridStartY + r * (rowH + rowGap);

      const isCurrent = c.isCurrentMonth;
      const isOff = c.isWeekend || c.isHoliday;
      const hasNote = c.holidays.length > 0;

      let fill = isClassic ? sp.cellBg : isLight ? "#ffffff" : "#1a2030";
      let stroke = isClassic ? sp.cellBorder : isLight ? "#e6e1d6" : "#2b344c";
      let strokeW = "1";
      let dayColor = isClassic ? sp.cellText : isLight ? "#18181b" : "#f1f5f9";
      let miniColor = isLight ? "#64748b" : "#94a3b8";

      if (!isCurrent) {
        fill = isLight
          ? isOff
            ? "#fff5f5"
            : "#f4f2ea"
          : isOff
            ? "#23141b"
            : "#141925";
        stroke = isLight
          ? isOff
            ? "#fecdd3"
            : "#eae6dc"
          : isOff
            ? "#4c1d2a"
            : "#21283b";
        dayColor = isLight
          ? isOff
            ? "#fca5a5"
            : "#a1a1aa"
          : isOff
            ? "#9f1239"
            : "#475569";
        miniColor = dayColor;
      } else if (c.isToday) {
        fill = isClassic ? sp.todayBg : isLight ? "#ecfdf5" : "#073528";
        stroke = c.isHoliday
          ? "#ef4444"
          : isClassic
            ? sp.todayBorder
            : "#10b981";
        strokeW = "2.5";
        dayColor = isClassic ? sp.todayText : isLight ? "#047857" : "#6ee7b7";
        miniColor = isClassic ? sp.subText : isLight ? "#059669" : "#34d399";
      } else if (c.isHoliday) {
        fill = isLight ? "#fff1f1" : "#2b161e";
        stroke = isLight ? "#ef4444" : "#dc2626";
        strokeW = "1.4";
        dayColor = isLight ? "#dc2626" : "#fca5a5";
        miniColor = isLight ? "#ef4444" : "#f87171";
      } else if (c.isWeekend) {
        dayColor = isLight ? "#dc2626" : "#fca5a5";
      }

      const hasCorners = Boolean(
        c.secondaryDayFormatted || c.tertiaryDayFormatted,
      );
      const centerY =
        y + (hasCorners ? (isSixRow ? 16 : 19.5) : rowH / 2 + 5.5);
      const dayFontSize = isSixRow ? 16 : 18.5;
      const miniFontSize = isSixRow ? 9 : 10;
      const bottomY = y + rowH - (isSixRow ? 3 : 4);

      const todayDot =
        isCurrent && c.isToday
          ? `<circle cx="${x + 8}" cy="${y + 7.5}" r="2.3" fill="${isClassic ? sp.accentHex : "#10b981"}"/>`
          : "";
      const holDot =
        isCurrent && hasNote && !c.isToday
          ? `<circle cx="${x + colW - 8}" cy="${y + 7.5}" r="2.3" fill="${c.isHoliday ? "#ef4444" : "#f59e0b"}"/>`
          : "";

      return `<g>
        <rect x="${x}" y="${y}" width="${colW}" height="${rowH}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>
        ${todayDot}
        ${holDot}
        <text x="${x + colW / 2}" y="${centerY}" text-anchor="middle" font-family="${fontFamily}" font-size="${dayFontSize}" font-weight="800" fill="${dayColor}">${escapeXml(c.primaryDayFormatted)}</text>
        ${c.secondaryDayFormatted ? `<text x="${x + 6}" y="${bottomY}" text-anchor="start" font-family="${fontFamily}" font-size="${miniFontSize}" font-weight="700" fill="${miniColor}">${escapeXml(c.secondaryDayFormatted)}</text>` : ""}
        ${c.tertiaryDayFormatted ? `<text x="${x + colW - 6}" y="${bottomY}" text-anchor="end" font-family="${fontFamily}" font-size="${miniFontSize}" font-weight="700" fill="${miniColor}">${escapeXml(c.tertiaryDayFormatted)}</text>` : ""}
      </g>`;
    })
    .join("");

  const footerY = gridStartY + gridH + 4;
  const footerSvg = eventLines
    .map((line, index) => {
      const spans = line
        .map(
          (entry) =>
            `<tspan fill="${entry.isHoliday ? (isLight ? "#b91c1c" : "#fca5a5") : titleColor}">${escapeXml(entry.text)}</tspan>`,
        )
        .join(`<tspan fill="${subColor}"> · </tspan>`);
      return `<text x="${centerX}" y="${footerY + 11.5 + index * 14.5}" text-anchor="middle" ${titleDir} font-family="${fontFamily}" font-size="10" font-weight="600">${spans}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">
  <rect x="1" y="${topCardY}" width="${totalW - 2}" height="${totalH - topCardY - 1}" rx="16" fill="${surfaceBg}" stroke="${cardBorder}" stroke-width="${cardBorderW}"/>
  ${titleSvg}
  ${weekBarSvg}
  ${cellsSvg}
  ${footerSvg}
</svg>`;
  return toSvgDataUri(svg);
}

function buildDayTileSvg(
  cell: MultiCalendarCell,
  resolvedTheme: ResolvedTheme,
  accentHex: string,
  todayBg: string,
  todayText: string,
  fontFamily: string,
  weekdayHeader?: string,
): string {
  const isClassic = resolvedTheme === "classic";
  const isLight = resolvedTheme === "light" || isClassic;
  const isOff = cell.isWeekend || cell.isHoliday;
  const bg = !cell.isCurrentMonth
    ? isLight
      ? "#f4f2ea"
      : "#141925"
    : cell.isToday
      ? isClassic
        ? todayBg
        : isLight
          ? "#ecfdf5"
          : "#073528"
      : cell.isHoliday
        ? isLight
          ? "#fff1f1"
          : "#2b161e"
        : isLight
          ? "#ffffff"
          : "#1a2030";
  const border = cell.isToday
    ? cell.isHoliday
      ? "#ef4444"
      : isClassic
        ? accentHex
        : "#10b981"
    : cell.isHoliday
      ? "#ef4444"
      : isLight
        ? "#dfd8ca"
        : "#2b344c";
  const dayColor = !cell.isCurrentMonth
    ? isLight
      ? "#a1a1aa"
      : "#475569"
    : cell.isToday
      ? isClassic
        ? todayText
        : isLight
          ? "#047857"
          : "#6ee7b7"
      : isOff
        ? isLight
          ? "#dc2626"
          : "#fca5a5"
        : isLight
          ? "#18181b"
          : "#f8fafc";
  const miniColor = isLight ? "#64748b" : "#94a3b8";
  const cardY = weekdayHeader ? 23 : 2;
  const holDot =
    cell.holidays.length > 0
      ? `<circle cx="144" cy="${cardY + 12}" r="4" fill="${cell.isHoliday ? "#ef4444" : "#f59e0b"}"/>`
      : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90" viewBox="0 0 160 90">
  ${weekdayHeader ? `<text x="80" y="18" text-anchor="middle" font-family="${fontFamily}" font-size="17" font-weight="800" fill="${cell.isWeekend ? "#ef4444" : miniColor}">${escapeXml(weekdayHeader)}</text>` : ""}
  <rect x="2" y="${cardY}" width="156" height="${88 - cardY}" rx="12" fill="${bg}" stroke="${border}" stroke-width="${cell.isToday ? "3" : "1.5"}"/>
  ${holDot}
  <text x="80" y="${weekdayHeader ? 56 : 47}" text-anchor="middle" font-family="${fontFamily}" font-size="${weekdayHeader ? 31 : 36}" font-weight="800" fill="${dayColor}">${escapeXml(cell.primaryDayFormatted)}</text>
  ${cell.secondaryDayFormatted ? `<text x="11" y="81" text-anchor="start" font-family="${fontFamily}" font-size="20" font-weight="800" fill="${miniColor}">${escapeXml(cell.secondaryDayFormatted)}</text>` : ""}
  ${cell.tertiaryDayFormatted ? `<text x="149" y="81" text-anchor="end" font-family="${fontFamily}" font-size="20" font-weight="800" fill="${miniColor}">${escapeXml(cell.tertiaryDayFormatted)}</text>` : ""}
</svg>`;
  return toSvgDataUri(svg);
}

function buildDayBadgeSvg(
  dayFormatted: string,
  isToday: boolean,
  isOff: boolean,
  resolvedTheme: ResolvedTheme,
  accentHex: string,
  todayBg: string,
  todayText: string,
  fontFamily: string,
): string {
  const isClassic = resolvedTheme === "classic";
  const isLight = resolvedTheme === "light" || isClassic;
  const bg = isToday
    ? isClassic
      ? todayBg
      : isLight
        ? "#ecfdf5"
        : "#073528"
    : isOff
      ? isLight
        ? "#fff1f1"
        : "#2b161e"
      : isLight
        ? "#fcfbf7"
        : "#1a2030";
  const border = isToday
    ? isClassic
      ? accentHex
      : "#10b981"
    : isOff
      ? "#ef4444"
      : isClassic
        ? accentHex
        : isLight
          ? "#94380a"
          : "#6366f1";
  const text = isToday
    ? isClassic
      ? todayText
      : isLight
        ? "#047857"
        : "#6ee7b7"
    : isOff
      ? isLight
        ? "#dc2626"
        : "#fca5a5"
      : isLight
        ? "#18181b"
        : "#e2e8f0";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect x="3" y="3" width="58" height="58" rx="16" fill="${bg}" stroke="${border}" stroke-width="2.5"/>
  <text x="32" y="42" text-anchor="middle" font-family="${fontFamily}" font-size="25" font-weight="800" fill="${text}">${escapeXml(dayFormatted)}</text>
</svg>`;
  return toSvgDataUri(svg);
}

export default function CalendarViewCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const language: AppLanguage = sanitizeLanguage(prefs.language);
  const numeralStyle: NumeralStyle = sanitizeNumeralStyle(prefs.numeralStyle);
  const themePref: AppTheme = sanitizeTheme(prefs.theme);
  const resolvedTheme = resolveEffectiveTheme(
    themePref,
    environment.appearance,
  );
  const fontFamily = resolveCardFontFamily(sanitizeCardFont(prefs.cardFont));
  const primaryCalendar: CalendarSystem = sanitizeCalendarSystem(
    prefs.primaryCalendar,
  );
  const secondaryCalendar: CalendarSlot = sanitizeCalendarSlot(
    prefs.secondaryCalendar,
    "gregorian",
  );
  const tertiaryCalendar: CalendarSlot = sanitizeCalendarSlot(
    prefs.tertiaryCalendar,
    "islamic",
  );
  const firstDayOfWeek: FirstDayOfWeek = sanitizeFirstDayOfWeek(
    prefs.firstDayOfWeek,
  );
  const weekendDays: WeekendPreset = sanitizeWeekendPreset(prefs.weekendDays);
  const holidayCountry: CountryCode = sanitizeCountryCode(prefs.holidayCountry);
  const enableOnlineSync = Boolean(prefs.enableOnlineHolidaySync);
  const validCalendarViews = new Set<CalendarViewMode>([
    "table",
    "season",
    "grid",
    "split",
    "list",
  ]);
  const defaultViewPref: CalendarViewPref =
    typeof prefs.defaultCalendarView === "string" &&
    validCalendarViews.has(prefs.defaultCalendarView as CalendarViewMode)
      ? (prefs.defaultCalendarView as CalendarViewMode)
      : "remember";
  const hijriOffset = sanitizeHijriOffset(prefs.hijriOffset);
  const yearBounds =
    primaryCalendar === "persian"
      ? { min: 1200, max: 1600 }
      : primaryCalendar === "islamic"
        ? { min: 1300, max: 1600 }
        : { min: 1900, max: 2200 };

  const copy = getUiStrings(language);
  const initialYm = resolvePrimaryYearMonth(
    primaryCalendar,
    new Date(),
    hijriOffset,
  );
  const [currentYear, setCurrentYear] = useState<number>(initialYm.year);
  const [currentMonth, setCurrentMonth] = useState<number>(initialYm.month);
  const [viewMode, setViewMode] = useState<CalendarViewMode>(
    defaultViewPref !== "remember" ? defaultViewPref : "table",
  );
  const [showSidebar, setShowSidebar] = useState<boolean>(false);
  const [selectedGridDate, setSelectedGridDate] = useState<string | null>(null);
  const [manualHolidays, setManualHolidays] = useState<{
    country: CountryCode;
    holidays: Record<string, HolidayEvent[]>;
  } | null>(null);
  const requestedYears = useMemo(() => {
    const firstMonth =
      viewMode === "season"
        ? Math.floor((currentMonth - 1) / 3) * 3 + 1
        : currentMonth;
    const lastMonth = viewMode === "season" ? firstMonth + 2 : currentMonth;
    const first = getCalendarMonthBounds(
      primaryCalendar,
      currentYear,
      firstMonth,
      hijriOffset,
    );
    const last = getCalendarMonthBounds(
      primaryCalendar,
      currentYear,
      lastMonth,
      hijriOffset,
    );
    const start = new Date(first.startDate.getTime() - 6 * 86400000);
    const end = new Date(
      last.startDate.getTime() + (last.totalDays + 12) * 86400000,
    );
    return [
      ...new Set([
        ...rollingHolidayYears(),
        ...holidayYearsForWindow(start, end),
      ]),
    ].sort();
  }, [primaryCalendar, currentYear, currentMonth, hijriOffset, viewMode]);
  const { holidays: syncedHolidays } = useHolidaySync(
    holidayCountry,
    enableOnlineSync,
    requestedYears,
  );
  const extraHolidays = useMemo(
    () => ({
      ...syncedHolidays,
      ...(manualHolidays?.country === holidayCountry
        ? manualHolidays.holidays
        : {}),
    }),
    [syncedHolidays, manualHolidays, holidayCountry],
  );

  useEffect(() => {
    if (defaultViewPref !== "remember") {
      setViewMode(defaultViewPref);
      return;
    }
    let mounted = true;
    LocalStorage.getItem<string>(CALENDAR_VIEW_STORAGE_KEY).then((saved) => {
      if (
        mounted &&
        (saved === "table" ||
          saved === "season" ||
          saved === "grid" ||
          saved === "split" ||
          saved === "list")
      ) {
        setViewMode(saved);
      }
    });
    return () => {
      mounted = false;
    };
  }, [defaultViewPref]);

  const changeViewMode = (next: CalendarViewMode) => {
    setViewMode(next);
    if (defaultViewPref === "remember") {
      LocalStorage.setItem(CALENDAR_VIEW_STORAGE_KEY, next).catch(() => {});
    }
  };

  const monthData = useMemo(
    () =>
      generateMultiCalendarMonth(primaryCalendar, currentYear, currentMonth, {
        secondaryCalendar,
        tertiaryCalendar,
        language,
        numeralStyle,
        firstDayOfWeek,
        weekendDays,
        hijriOffset,
        holidayCountry,
        extraGregorianMap: extraHolidays,
      }),
    [
      primaryCalendar,
      currentYear,
      currentMonth,
      secondaryCalendar,
      tertiaryCalendar,
      language,
      numeralStyle,
      firstDayOfWeek,
      weekendDays,
      hijriOffset,
      holidayCountry,
      extraHolidays,
    ],
  );

  const quarterMonths = useMemo(() => {
    const quarterStart = Math.floor((currentMonth - 1) / 3) * 3 + 1;
    return [quarterStart, quarterStart + 1, quarterStart + 2].map((m) =>
      generateMultiCalendarMonth(primaryCalendar, currentYear, m, {
        secondaryCalendar,
        tertiaryCalendar,
        language,
        numeralStyle,
        firstDayOfWeek,
        weekendDays,
        hijriOffset,
        holidayCountry,
        extraGregorianMap: extraHolidays,
      }),
    );
  }, [
    primaryCalendar,
    currentYear,
    currentMonth,
    secondaryCalendar,
    tertiaryCalendar,
    language,
    numeralStyle,
    firstDayOfWeek,
    weekendDays,
    hijriOffset,
    holidayCountry,
    extraHolidays,
  ]);

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      if (currentYear <= yearBounds.min) return;
      setCurrentYear((y) => Math.max(yearBounds.min, y - 1));
      setCurrentMonth(12);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      if (currentYear >= yearBounds.max) return;
      setCurrentYear((y) => Math.min(yearBounds.max, y + 1));
      setCurrentMonth(1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleResetToday = () => {
    const todayYm = resolvePrimaryYearMonth(
      primaryCalendar,
      new Date(),
      hijriOffset,
    );
    setCurrentYear(todayYm.year);
    setCurrentMonth(todayYm.month);
  };

  const handleManualOnlineSync = async () => {
    if (!supportsHolidaySync(holidayCountry)) {
      await showToast({
        style: Toast.Style.Animated,
        title: copy.offlineHolidaysActive,
        message: holidayCountry,
      });
      return;
    }
    try {
      const { holidays, failedYears } = await syncHolidayYears(
        holidayCountry,
        requestedYears,
        true,
      );
      setManualHolidays({ country: holidayCountry, holidays });
      await showToast({
        style: failedYears.length ? Toast.Style.Failure : Toast.Style.Success,
        title: failedYears.length ? copy.syncFailed : copy.syncSuccess,
        message: failedYears.length
          ? `${holidayCountry} • ${failedYears.join(", ")}`
          : requestedYears.length > 0
            ? `${holidayCountry} • ${requestedYears[0]}–${requestedYears[requestedYears.length - 1]}`
            : holidayCountry,
      });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: copy.syncFailed,
        message: String(err),
      });
    }
  };

  const handleCopy = async (text: string, title: string) => {
    await Clipboard.copy(text);
    await showToast({
      style: Toast.Style.Success,
      title: copy.copied,
      message: title,
    });
  };

  const navTitle = monthData.monthHolidaySummary
    ? `${monthData.monthName} ${monthData.yearFormatted}  •  ${monthData.monthHolidaySummary}`
    : `${monthData.monthName} ${monthData.yearFormatted}`;

  const sharedActionSections = (
    <>
      <ActionPanel.Section title={copy.navigation}>
        <Action
          title={copy.goToToday}
          icon={Icon.Calendar}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "t" },
            Windows: { modifiers: ["ctrl"], key: "t" },
          }}
          onAction={handleResetToday}
        />
        <Action
          title={copy.nextMonth}
          icon={Icon.ArrowRight}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "]" },
            Windows: { modifiers: ["ctrl"], key: "]" },
          }}
          onAction={handleNextMonth}
        />
        <Action
          title={copy.prevMonth}
          icon={Icon.ArrowLeft}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "[" },
            Windows: { modifiers: ["ctrl"], key: "[" },
          }}
          onAction={handlePrevMonth}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title={copy.viewAndPanel}>
        <Action
          title={copy.viewMonthly}
          icon={Icon.Calendar}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "1" },
            Windows: { modifiers: ["ctrl"], key: "1" },
          }}
          onAction={() => changeViewMode("table")}
        />
        <Action
          title={copy.viewQuarter}
          icon={Icon.Sun}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "2" },
            Windows: { modifiers: ["ctrl"], key: "2" },
          }}
          onAction={() => changeViewMode("season")}
        />
        <Action
          title={copy.viewGrid}
          icon={Icon.AppWindowGrid3x3}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "3" },
            Windows: { modifiers: ["ctrl"], key: "3" },
          }}
          onAction={() => changeViewMode("grid")}
        />
        <Action
          title={copy.viewSplit}
          icon={Icon.Sidebar}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "4" },
            Windows: { modifiers: ["ctrl"], key: "4" },
          }}
          onAction={() => changeViewMode("split")}
        />
        <Action
          title={copy.viewList}
          icon={Icon.List}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "5" },
            Windows: { modifiers: ["ctrl"], key: "5" },
          }}
          onAction={() => changeViewMode("list")}
        />
        {(viewMode === "table" || viewMode === "season") && (
          <Action
            title={showSidebar ? copy.hideInfoPanel : copy.showInfoPanel}
            icon={Icon.Sidebar}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "m" },
              Windows: { modifiers: ["ctrl"], key: "m" },
            }}
            onAction={() => setShowSidebar((prev) => !prev)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title={copy.settings}>
        <Action
          title={copy.syncOnlineHolidays}
          icon={Icon.Cloud}
          onAction={handleManualOnlineSync}
        />
        <Action
          title={copy.extensionPrefs}
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </ActionPanel.Section>
    </>
  );

  const renderDayCopyFormatsSubmenu = (date: Date) => {
    const extraCalendars = [secondaryCalendar, tertiaryCalendar].filter(
      (cal, idx, arr): cal is CalendarSystem =>
        cal !== "none" && cal !== primaryCalendar && arr.indexOf(cal) === idx,
    );
    return (
      <ActionPanel.Submenu
        title={copy.copyFormats}
        icon={Icon.CopyClipboard}
        shortcut={Keyboard.Shortcut.Common.Copy}
      >
        <ActionPanel.Section
          title={getCalendarLabel(primaryCalendar, language)}
        >
          {buildCopyFormatVariants(
            primaryCalendar,
            date,
            language,
            hijriOffset,
            numeralStyle,
          ).map((variant) => (
            <Action
              key={`${primaryCalendar}-${variant.id}`}
              title={`${variant.label} (${variant.value})`}
              icon={Icon.Clipboard}
              onAction={() => handleCopy(variant.value, variant.value)}
            />
          ))}
        </ActionPanel.Section>
        {extraCalendars.map((cal) => (
          <ActionPanel.Section
            key={cal}
            title={getCalendarLabel(cal, language)}
          >
            {buildCopyFormatVariants(
              cal,
              date,
              language,
              hijriOffset,
              numeralStyle === "calendar" ? "calendar" : "auto",
            )
              .filter(
                (v) => v.id === "slash" || v.id === "dash" || v.id === "dot",
              )
              .map((variant) => (
                <Action
                  key={`${cal}-${variant.id}`}
                  title={`${variant.label} (${variant.value})`}
                  icon={Icon.Clipboard}
                  onAction={() => handleCopy(variant.value, variant.value)}
                />
              ))}
          </ActionPanel.Section>
        ))}
      </ActionPanel.Submenu>
    );
  };

  const monthActionDate =
    monthData.days.find((d) => d.isToday)?.fullDate ??
    monthData.days[0]?.fullDate ??
    getLocalTodayUtcNoon();

  const sharedActions = (
    <ActionPanel>
      {renderDayCopyFormatsSubmenu(monthActionDate)}
      {sharedActionSections}
    </ActionPanel>
  );

  const renderOccasionsMetadata = (months: MultiCalendarMonthData[]) => (
    <Detail.Metadata>
      {months.flatMap((m, mIdx) => {
        const items = collectMonthOccasions(m);
        const countLabel = formatDigitsWithStyle(
          items.length,
          numeralStyle,
          language,
          primaryCalendar,
        );
        const nodes: ReactNode[] = [];
        if (mIdx > 0) {
          nodes.push(
            <Detail.Metadata.Separator key={`sep-top-${m.year}-${m.month}`} />,
          );
        }
        nodes.push(
          <Detail.Metadata.Label
            key={`hdr-${m.year}-${m.month}`}
            title={`${m.monthName} ${m.yearFormatted}`}
            text={`${countLabel} ${copy.holidaysLabel}`}
          />,
        );
        nodes.push(
          <Detail.Metadata.Separator key={`sep-hdr-${m.year}-${m.month}`} />,
        );
        if (items.length === 0) {
          nodes.push(
            <Detail.Metadata.Label
              key={`empty-${m.year}-${m.month}`}
              title={copy.holidaysLabel}
              text={copy.noHolidays}
            />,
          );
        } else {
          items.forEach((item, idx) => {
            nodes.push(
              <Detail.Metadata.Label
                key={`occ-${m.year}-${m.month}-${idx}-${item.firstDay}`}
                title={`${item.dayLabel} ${m.monthName}`}
                icon={{
                  source: Icon.CircleFilled,
                  tintColor: item.isHoliday ? Color.Red : Color.Orange,
                }}
                text={{
                  value: item.title,
                  color: item.isHoliday ? Color.Red : Color.PrimaryText,
                }}
              />,
            );
          });
        }
        return nodes;
      })}
    </Detail.Metadata>
  );

  const renderViewDropdown = (kind: "grid" | "list") => {
    const onChange = (val: string) => changeViewMode(val as CalendarViewMode);
    if (kind === "grid") {
      return (
        <Grid.Dropdown tooltip="View" value={viewMode} onChange={onChange}>
          <Grid.Dropdown.Item title={copy.viewMonthly} value="table" />
          <Grid.Dropdown.Item title={copy.viewQuarter} value="season" />
          <Grid.Dropdown.Item title={copy.viewGrid} value="grid" />
          <Grid.Dropdown.Item title={copy.viewSplit} value="split" />
          <Grid.Dropdown.Item title={copy.viewList} value="list" />
        </Grid.Dropdown>
      );
    }
    return (
      <List.Dropdown tooltip="View" value={viewMode} onChange={onChange}>
        <List.Dropdown.Item title={copy.viewMonthly} value="table" />
        <List.Dropdown.Item title={copy.viewQuarter} value="season" />
        <List.Dropdown.Item title={copy.viewGrid} value="grid" />
        <List.Dropdown.Item title={copy.viewSplit} value="split" />
        <List.Dropdown.Item title={copy.viewList} value="list" />
      </List.Dropdown>
    );
  };

  if (viewMode === "table") {
    const uri = buildMultiCalendarCardSvg(
      monthData,
      resolvedTheme,
      weekendDays,
      false,
      fontFamily,
    );
    return (
      <Detail
        markdown={`![${monthData.monthName} ${monthData.yearFormatted}](${uri})`}
        navigationTitle={navTitle}
        actions={sharedActions}
        metadata={
          showSidebar ? renderOccasionsMetadata([monthData]) : undefined
        }
      />
    );
  }

  if (viewMode === "season") {
    const cardsMd = quarterMonths
      .map(
        (m) =>
          `![${m.monthName}](${buildMultiCalendarCardSvg(m, resolvedTheme, weekendDays, true, fontFamily, m.month === currentMonth)})`,
      )
      .join("\n\n");
    return (
      <Detail
        markdown={cardsMd}
        navigationTitle={`${copy.viewQuarter} • ${monthData.yearFormatted}`}
        actions={sharedActions}
        metadata={
          showSidebar ? renderOccasionsMetadata(quarterMonths) : undefined
        }
      />
    );
  }

  if (viewMode === "grid") {
    const orderedCells = arrangeWeeksForDisplay(
      monthData.gridCells,
      monthData.isRtl,
    );
    const orderedHeaders = monthData.isRtl
      ? [...monthData.weekdayHeaders].reverse()
      : monthData.weekdayHeaders;
    const dateId = (cell: MultiCalendarCell) =>
      cell.fullDate.toISOString().slice(0, 10);
    const selectedCell =
      orderedCells.find((cell) => dateId(cell) === selectedGridDate) ??
      monthData.days.find((cell) => cell.isToday) ??
      monthData.days[0] ??
      orderedCells[0];
    const selectedId = selectedCell ? dateId(selectedCell) : undefined;
    const selectedTitle = selectedCell
      ? `${selectedCell.weekdayLabel} ${selectedCell.primaryDayFormatted}`
      : `${monthData.monthName} ${monthData.yearFormatted}`;
    const selectedNavTitle = selectedCell?.holidaySummary
      ? `${selectedTitle} • ${selectedCell.holidaySummary}`
      : `${monthData.monthName} ${monthData.yearFormatted} • ${selectedTitle}`;

    return (
      <Grid
        columns={7}
        aspectRatio="16/9"
        fit={Grid.Fit.Fill}
        inset={Grid.Inset.Zero}
        navigationTitle={selectedNavTitle}
        filtering={false}
        selectedItemId={selectedId}
        onSelectionChange={setSelectedGridDate}
        searchBarAccessory={renderViewDropdown("grid")}
      >
        <Grid.Section
          title={
            selectedCell?.holidaySummary
              ? `${monthData.monthName} ${monthData.yearFormatted}  •  ${selectedCell.isHoliday ? "🔴 " : ""}${selectedCell.holidaySummary}`
              : `${monthData.monthName} ${monthData.yearFormatted}`
          }
        >
          {orderedCells.map((cell, idx) => {
            const tileUri = buildDayTileSvg(
              cell,
              resolvedTheme,
              monthData.seasonPalette.accentHex,
              monthData.seasonPalette.todayBg,
              monthData.seasonPalette.todayText,
              fontFamily,
              idx < 7 ? orderedHeaders[idx].label : undefined,
            );
            const summary = [
              cell.persianFormatted,
              cell.islamicFormatted,
              cell.gregorianFormatted,
            ].join("\n");
            return (
              <Grid.Item
                key={dateId(cell)}
                id={dateId(cell)}
                content={{
                  value: { source: tileUri },
                  tooltip: cell.holidaySummary || cell.weekdayLabel,
                }}
                keywords={[
                  cell.primaryDayFormatted,
                  cell.weekdayLabel,
                  cell.persianFormatted,
                  cell.gregorianFormatted,
                  cell.holidaySummary,
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title={copy.copyAll}
                      icon={Icon.Clipboard}
                      onAction={() =>
                        handleCopy(summary, cell.primaryDayFormatted)
                      }
                    />
                    {renderDayCopyFormatsSubmenu(cell.fullDate)}
                    <Action
                      title={copy.viewSplit}
                      icon={Icon.Sidebar}
                      onAction={() => changeViewMode("split")}
                    />
                    {sharedActionSections}
                  </ActionPanel>
                }
              />
            );
          })}
        </Grid.Section>
      </Grid>
    );
  }

  // SPLIT-PANE DAY LIST (Live right-hand detail panel with holidays & occasions)
  if (viewMode === "split") {
    return (
      <List
        isShowingDetail
        navigationTitle={navTitle}
        searchBarAccessory={renderViewDropdown("list")}
      >
        <List.Section
          title={`${monthData.monthName} ${monthData.yearFormatted}`}
          subtitle={monthData.secondarySpan || undefined}
        >
          {monthData.days.map((day) => {
            const isOff = day.isWeekend || day.isHoliday;
            const summary = [
              day.persianFormatted,
              day.islamicFormatted,
              day.gregorianFormatted,
            ].join("\n");
            const detailMd = [
              `## ${day.weekdayLabel} — ${day.primaryDayFormatted} ${monthData.monthName} ${monthData.yearFormatted}`,
              "",
              day.holidays.length > 0
                ? `### ${copy.holidaysLabel}\n${day.holidays.map((h) => `- **${h.title}** (${h.isHoliday ? copy.officialHoliday : copy.observance})`).join("\n")}`
                : `*${copy.noHolidays}*`,
            ].join("\n");

            return (
              <List.Item
                key={day.primaryDay}
                id={`split-${day.primaryDay}`}
                title={`${day.primaryDayFormatted} ${day.weekdayLabel}`}
                subtitle={day.holidays[0]?.title || undefined}
                icon={{
                  source: buildDayBadgeSvg(
                    day.primaryDayFormatted,
                    day.isToday,
                    isOff,
                    resolvedTheme,
                    monthData.seasonPalette.accentHex,
                    monthData.seasonPalette.todayBg,
                    monthData.seasonPalette.todayText,
                    fontFamily,
                  ),
                }}
                keywords={[
                  day.primaryDayFormatted,
                  day.weekdayLabel,
                  day.holidaySummary,
                  day.gregorianNumeric,
                  day.persianNumeric,
                ]}
                detail={
                  <List.Item.Detail
                    markdown={detailMd}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label
                          title={getCalendarLabel("persian", language)}
                          text={day.persianFormatted}
                        />
                        <List.Item.Detail.Metadata.Label
                          title={getCalendarLabel("islamic", language)}
                          text={day.islamicFormatted}
                        />
                        <List.Item.Detail.Metadata.Label
                          title={getCalendarLabel("gregorian", language)}
                          text={day.gregorianFormatted}
                        />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title={copy.seasonLabel}
                          text={monthData.seasonPalette.label[language]}
                        />
                        {isOff && (
                          <List.Item.Detail.Metadata.TagList
                            title={copy.statusLabel}
                          >
                            <List.Item.Detail.Metadata.TagList.Item
                              text={
                                day.isHoliday
                                  ? copy.officialHoliday
                                  : copy.weekend
                              }
                              color={Color.Red}
                            />
                          </List.Item.Detail.Metadata.TagList>
                        )}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel>
                    <Action
                      title={copy.copyAll}
                      icon={Icon.Clipboard}
                      onAction={() =>
                        handleCopy(summary, day.primaryDayFormatted)
                      }
                    />
                    {renderDayCopyFormatsSubmenu(day.fullDate)}
                    {sharedActionSections}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      </List>
    );
  }

  return (
    <List
      navigationTitle={navTitle}
      searchBarAccessory={renderViewDropdown("list")}
    >
      <List.Section
        title={`${monthData.monthName} ${monthData.yearFormatted}`}
        subtitle={monthData.secondarySpan || undefined}
      >
        {monthData.days.map((day) => {
          const isOff = day.isWeekend || day.isHoliday;
          const summary = [
            day.persianFormatted,
            day.islamicFormatted,
            day.gregorianFormatted,
          ].join("\n");
          const accessories: List.Item.Accessory[] = [];
          if (day.secondaryDayFormatted)
            accessories.push({ text: day.secondaryDayFormatted });
          if (day.tertiaryDayFormatted)
            accessories.push({ text: day.tertiaryDayFormatted });
          if (day.isHoliday)
            accessories.push({
              tag: { value: copy.officialHoliday, color: Color.Red },
            });
          else if (day.isToday)
            accessories.push({
              tag: { value: copy.today, color: Color.Green },
            });
          return (
            <List.Item
              key={day.primaryDay}
              id={`day-${day.primaryDay}`}
              title={`${day.weekdayLabel} — ${day.primaryDayFormatted} ${monthData.monthName}`}
              subtitle={day.holidaySummary || undefined}
              icon={{
                source: buildDayBadgeSvg(
                  day.primaryDayFormatted,
                  day.isToday,
                  isOff,
                  resolvedTheme,
                  monthData.seasonPalette.accentHex,
                  monthData.seasonPalette.todayBg,
                  monthData.seasonPalette.todayText,
                  fontFamily,
                ),
              }}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action
                    title={copy.copyAll}
                    icon={Icon.Clipboard}
                    onAction={() =>
                      handleCopy(summary, day.primaryDayFormatted)
                    }
                  />
                  {renderDayCopyFormatsSubmenu(day.fullDate)}
                  {sharedActionSections}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
