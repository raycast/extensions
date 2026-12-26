import {
  Widget,
  ActionPanel,
  Action,
  Clipboard,
  Color,
  Icon,
  environment,
  getPreferenceValues,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppLanguage,
  CalendarSlot,
  CalendarSystem,
  CardFont,
  CountryCode,
  FirstDayOfWeek,
  LocalizedDateEntry,
  NumeralStyle,
  WeekendPreset,
  WidgetClickAction,
  WidgetSize,
  bidiIsolateLtr,
  bidiIsolateRtl,
  buildAnalogClockSvg,
  buildBigDayBadgeSvg,
  fitPrioritizedSegments,
  formatDigitsWithStyle,
  getHolidaysForMultiDate,
  getLocalTodayUtcNoon,
  getLocalizedDateEntry,
  getUiStrings,
  isWeekendJsDay,
  resolveCardFontFamily,
  sanitizeCalendarSlot,
  sanitizeCalendarSystem,
  sanitizeCardFont,
  sanitizeCountryCode,
  sanitizeFirstDayOfWeek,
  sanitizeHijriOffset,
  sanitizeLanguage,
  sanitizeNumeralStyle,
  sanitizeWeekendPreset,
  sanitizeWidgetClickAction,
  sanitizeWidgetSize,
  truncateLogical,
} from "../utils/date";
import { holidayYearsForWindow, useHolidaySync } from "../utils/holiday-cache";

type WidgetFace = "rows" | "stats" | "tiles" | "status" | "hero" | "week";
type WidgetCalendarOverride = CalendarSystem | "inherit";
type WidgetSlotOverride = CalendarSlot | "inherit";

const VALID_WIDGET_FACES = new Set<WidgetFace>([
  "rows",
  "stats",
  "tiles",
  "status",
  "hero",
  "week",
]);

interface WidgetPreferences {
  language?: AppLanguage;
  numeralStyle?: NumeralStyle;
  cardFont?: CardFont;
  widgetNumeralStyle?: NumeralStyle | "inherit";
  primaryCalendar?: CalendarSystem;
  secondaryCalendar?: CalendarSlot;
  tertiaryCalendar?: CalendarSlot;
  firstDayOfWeek?: FirstDayOfWeek;
  weekendDays?: WeekendPreset;
  hijriOffset?: string;
  holidayCountry?: CountryCode;
  enableOnlineHolidaySync?: boolean;
  widgetFace?: WidgetFace;
  widgetClickAction?: WidgetClickAction;
  widgetSize?: WidgetSize;
  widgetHideRowAccessories?: boolean;
  widgetPrimaryCalendar?: WidgetCalendarOverride;
  widgetSecondaryCalendar?: WidgetSlotOverride;
  widgetTertiaryCalendar?: WidgetSlotOverride;
}

function sanitizeWidgetFace(value: unknown): WidgetFace {
  return typeof value === "string" &&
    VALID_WIDGET_FACES.has(value as WidgetFace)
    ? (value as WidgetFace)
    : "status";
}

function getOrderedActiveCalendars(
  primary: CalendarSystem,
  secondary: CalendarSlot,
  tertiary: CalendarSlot,
): CalendarSystem[] {
  const result: CalendarSystem[] = [primary];
  if (secondary !== "none" && !result.includes(secondary))
    result.push(secondary);
  if (tertiary !== "none" && !result.includes(tertiary)) result.push(tertiary);
  return result;
}

function compactWeekdayForTile(
  entry: LocalizedDateEntry,
  language: AppLanguage,
): string {
  if (language === "en") return entry.weekday.slice(0, 3);
  return entry.weekday;
}

function getBudgets(size: WidgetSize, isRtl: boolean) {
  if (size === "wide") {
    return {
      status: isRtl ? 64 : 78,
      rowsAccessory: isRtl ? 58 : 72,
      rowsTitle: isRtl ? 40 : 48,
      week: isRtl ? 44 : 54,
      heroPrimary: isRtl ? 50 : 60,
      heroExtra: isRtl ? 28 : 34,
      stats: (count: number) =>
        count === 1
          ? isRtl
            ? 54
            : 64
          : count === 2
            ? isRtl
              ? 32
              : 40
            : isRtl
              ? 24
              : 30,
    };
  }
  if (size === "compact") {
    return {
      status: isRtl ? 26 : 34,
      rowsAccessory: isRtl ? 20 : 26,
      rowsTitle: isRtl ? 22 : 28,
      week: isRtl ? 22 : 26,
      heroPrimary: isRtl ? 24 : 30,
      heroExtra: isRtl ? 16 : 20,
      stats: (count: number) =>
        count === 1
          ? isRtl
            ? 26
            : 32
          : count === 2
            ? isRtl
              ? 18
              : 22
            : isRtl
              ? 14
              : 18,
    };
  }
  return {
    status: isRtl ? 40 : 52,
    rowsAccessory: isRtl ? 34 : 44,
    rowsTitle: isRtl ? 28 : 36,
    week: isRtl ? 30 : 36,
    heroPrimary: isRtl ? 34 : 42,
    heroExtra: isRtl ? 22 : 26,
    stats: (count: number) =>
      count === 1
        ? isRtl
          ? 38
          : 46
        : count === 2
          ? isRtl
            ? 24
            : 30
          : isRtl
            ? 18
            : 24,
  };
}

export default function TodayDateWidget() {
  const prefs = getPreferenceValues<WidgetPreferences>();
  const language = sanitizeLanguage(prefs.language);
  const isRtl = language !== "en";
  const numeralStyle =
    prefs.widgetNumeralStyle && prefs.widgetNumeralStyle !== "inherit"
      ? sanitizeNumeralStyle(prefs.widgetNumeralStyle)
      : sanitizeNumeralStyle(prefs.numeralStyle);
  const primaryCalendar =
    prefs.widgetPrimaryCalendar && prefs.widgetPrimaryCalendar !== "inherit"
      ? sanitizeCalendarSystem(prefs.widgetPrimaryCalendar)
      : sanitizeCalendarSystem(prefs.primaryCalendar);
  const secondaryCalendar =
    prefs.widgetSecondaryCalendar && prefs.widgetSecondaryCalendar !== "inherit"
      ? sanitizeCalendarSlot(prefs.widgetSecondaryCalendar, "gregorian")
      : sanitizeCalendarSlot(prefs.secondaryCalendar, "gregorian");
  const tertiaryCalendar =
    prefs.widgetTertiaryCalendar && prefs.widgetTertiaryCalendar !== "inherit"
      ? sanitizeCalendarSlot(prefs.widgetTertiaryCalendar, "islamic")
      : sanitizeCalendarSlot(prefs.tertiaryCalendar, "islamic");
  const firstDayOfWeek = sanitizeFirstDayOfWeek(prefs.firstDayOfWeek);
  const weekendDays = sanitizeWeekendPreset(prefs.weekendDays);
  const holidayCountry = sanitizeCountryCode(prefs.holidayCountry);
  const hijriOffset = sanitizeHijriOffset(prefs.hijriOffset);
  const widgetFace = sanitizeWidgetFace(prefs.widgetFace);
  const clickAction = sanitizeWidgetClickAction(prefs.widgetClickAction);
  const widgetSize = sanitizeWidgetSize(prefs.widgetSize);
  const hideRowAccessories = Boolean(prefs.widgetHideRowAccessories);
  const fontFamily = resolveCardFontFamily(sanitizeCardFont(prefs.cardFont));
  const appearance = environment.appearance;
  const budgets = getBudgets(widgetSize, isRtl);
  const activeCalendars = useMemo(
    () =>
      getOrderedActiveCalendars(
        primaryCalendar,
        secondaryCalendar,
        tertiaryCalendar,
      ),
    [primaryCalendar, secondaryCalendar, tertiaryCalendar],
  );
  const copy = getUiStrings(language);
  const [clockNow, setClockNow] = useState<Date>(() => new Date());
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (widgetFace !== "tiles") return;
    const timer = setInterval(() => {
      setClockNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [widgetFace]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);
  const todayUtc = getLocalTodayUtcNoon(clockNow);
  const todayKey = todayUtc.getTime();
  const holidayYears = useMemo(
    () =>
      holidayYearsForWindow(
        new Date(todayKey - 6 * 86400000),
        new Date(todayKey + 6 * 86400000),
      ),
    [todayKey],
  );
  const { holidays: extraHolidays, isLoading: isLoadingHolidays } =
    useHolidaySync(
      holidayCountry,
      Boolean(prefs.enableOnlineHolidaySync),
      holidayYears,
      true,
    );

  const directional = (value: string) =>
    isRtl && value ? bidiIsolateRtl(value) : value;
  const numeric = (value: string) => (value ? bidiIsolateLtr(value) : value);

  const getDay = useCallback(
    (date: Date) => {
      const entries = activeCalendars.map((calendar) =>
        getLocalizedDateEntry(
          calendar,
          date,
          language,
          hijriOffset,
          numeralStyle,
        ),
      );
      const holidays = getHolidaysForMultiDate(
        date,
        holidayCountry,
        hijriOffset,
        extraHolidays,
      );
      const isWeekend = isWeekendJsDay(date.getUTCDay(), weekendDays);
      const isOff = isWeekend || holidays.some((holiday) => holiday.isHoliday);
      const holidayText = holidays.map((holiday) => holiday.title).join(" · ");
      return {
        id: date.toISOString().slice(0, 10),
        entries,
        main: entries[0],
        holidays,
        holidayText,
        isOff,
        note: holidayText || (isWeekend ? copy.weekend : ""),
        isToday: date.getTime() === todayKey,
        copyText: entries.map((entry) => entry.fullFormatted).join(" | "),
      };
    },
    [
      activeCalendars,
      language,
      hijriOffset,
      numeralStyle,
      holidayCountry,
      extraHolidays,
      weekendDays,
      copy.weekend,
      todayKey,
    ],
  );

  const today = useMemo(() => getDay(new Date(todayKey)), [getDay, todayKey]);
  const primaryEntry = today.main;
  const tileDays = useMemo(() => {
    if (widgetFace !== "tiles") return [];
    return Array.from({ length: 4 }, (_, index) => {
      const day = getDay(new Date(todayKey + index * 86400000));
      return {
        day,
        badgeSvg:
          index === 0
            ? ""
            : buildBigDayBadgeSvg(
                day.main.dayFormatted,
                appearance,
                day.isOff,
                false,
                fontFamily,
              ),
      };
    });
  }, [widgetFace, getDay, todayKey, appearance, fontFamily]);

  // Put each occasion and each calendar on its own isolated line so RTL/LTR never collide.
  const dayTooltip = (day: ReturnType<typeof getDay>) => {
    const lines: string[] = [];
    if (day.holidays.length > 0) {
      for (const holiday of day.holidays) {
        lines.push(directional(holiday.title));
      }
    } else if (day.note) {
      lines.push(directional(day.note));
    }
    day.entries.forEach((entry, index) => {
      const dateLine = `${entry.fullFormatted} (${numeric(entry.numericFormatted)})`;
      lines.push(
        directional(
          index === 0 && day.isToday ? `${copy.today}: ${dateLine}` : dateLine,
        ),
      );
    });
    return lines.join("\n");
  };

  const entryTooltip = (
    entry: LocalizedDateEntry,
    day: ReturnType<typeof getDay>,
  ) => {
    const lines: string[] = [];
    if (day.holidays.length > 0) {
      for (const holiday of day.holidays) {
        lines.push(directional(holiday.title));
      }
    } else if (day.note) {
      lines.push(directional(day.note));
    }
    const prefix = day.isToday ? `${copy.today} · ${entry.label}` : entry.label;
    lines.push(
      directional(
        `${prefix}: ${entry.fullFormatted} (${numeric(entry.numericFormatted)})`,
      ),
    );
    return lines.join("\n");
  };

  const openCalendar = async () => {
    try {
      await launchCommand({
        name: "calendar-view",
        type: LaunchType.UserInitiated,
      });
    } catch (error) {
      console.error("Failed to open calendar-view from widget:", error);
    }
  };

  const openTodayCommand = async () => {
    try {
      await launchCommand({
        name: "current-date",
        type: LaunchType.UserInitiated,
      });
    } catch (error) {
      console.error("Failed to open current-date from widget:", error);
    }
  };

  const handleWidgetCopy = async (content: string, preview?: string) => {
    try {
      await Clipboard.copy(content);
      setCopiedFeedback(preview ?? content);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedFeedback(null);
        copyTimerRef.current = null;
      }, 1800);
    } catch (error) {
      console.error("Failed to copy from widget:", error);
    }
  };

  const renderOpenCalendarAction = (key: string) => (
    <Action
      key={key}
      title={copy.openCalendar}
      icon={Icon.Calendar}
      onAction={openCalendar}
    />
  );

  const renderOpenTodayAction = (key: string) => (
    <Action
      key={key}
      title={copy.openToday}
      icon={Icon.Clock}
      onAction={openTodayCommand}
    />
  );

  // Item-level actions only (no container-level sharedActions and no Extension Preferences)
  // so Raycast does not duplicate items below a divider or duplicate Configure Widget / Extension.
  // Raycast runs the first action inside ActionPanel when the widget or item is clicked.
  const entryActions = (entry: LocalizedDateEntry, allDates: string) => {
    const keyPrefix = `entry-${entry.calendar}-${entry.numericFormatted}`;
    const copyNumericAction = (
      <Action
        key={`${keyPrefix}-copy-numeric`}
        title={copy.copyNumeric}
        icon={Icon.Clipboard}
        onAction={() =>
          handleWidgetCopy(entry.numericFormatted, entry.numericFormatted)
        }
      />
    );
    const copyFullAction = (
      <Action
        key={`${keyPrefix}-copy-full`}
        title={copy.copyFull}
        icon={Icon.Clipboard}
        onAction={() =>
          handleWidgetCopy(entry.fullFormatted, entry.fullFormatted)
        }
      />
    );
    const copyAllAction = (
      <Action
        key={`${keyPrefix}-copy-all`}
        title={copy.copyAll}
        icon={Icon.Clipboard}
        onAction={() => handleWidgetCopy(allDates, entry.numericFormatted)}
      />
    );

    return (
      <ActionPanel>
        {clickAction === "today" ? (
          <>
            {renderOpenTodayAction(`${keyPrefix}-open-today`)}
            {renderOpenCalendarAction(`${keyPrefix}-open-calendar`)}
            {copyNumericAction}
            {copyFullAction}
            {copyAllAction}
          </>
        ) : clickAction === "copy" ? (
          <>
            {copyNumericAction}
            {copyFullAction}
            {copyAllAction}
            {renderOpenCalendarAction(`${keyPrefix}-open-calendar`)}
            {renderOpenTodayAction(`${keyPrefix}-open-today`)}
          </>
        ) : (
          <>
            {renderOpenCalendarAction(`${keyPrefix}-open-calendar`)}
            {renderOpenTodayAction(`${keyPrefix}-open-today`)}
            {copyNumericAction}
            {copyFullAction}
            {copyAllAction}
          </>
        )}
      </ActionPanel>
    );
  };

  if (copiedFeedback !== null) {
    return (
      <Widget.Stats isLoading={false}>
        <Widget.Stats.Item
          id="copied-feedback"
          value={directional(`✅ ${copy.copied}`)}
          title={directional(truncateLogical(copiedFeedback, isRtl ? 26 : 32))}
        />
      </Widget.Stats>
    );
  }

  // Status face: clean numeric date with NO ring, priority-fitted title, and occasion-first tooltip.
  if (widgetFace === "status") {
    const titleText = fitPrioritizedSegments(
      [
        { text: primaryEntry.weekdayDayMonth, required: true },
        { text: today.note },
        ...today.entries.slice(1).map((entry) => ({
          text: `${entry.dayFormatted} ${entry.monthName}`,
        })),
      ],
      budgets.status,
    );
    return (
      <Widget.Stats isLoading={isLoadingHolidays}>
        <Widget.Stats.Item
          id="status-today"
          value={numeric(primaryEntry.numericFormatted)}
          title={directional(titleText)}
          tooltip={dayTooltip(today)}
          actions={entryActions(primaryEntry, today.copyText)}
        />
      </Widget.Stats>
    );
  }

  // Stats Ring face: budget scales with BOTH widgetSize and active calendar count.
  if (widgetFace === "stats") {
    const itemCount = today.entries.length;
    const statsBudget = budgets.stats(itemCount);
    const yearPercent = Math.round(primaryEntry.dayOfYearFraction * 100);
    const yearPercentText = `${formatDigitsWithStyle(yearPercent, numeralStyle, language, primaryCalendar)}%`;
    return (
      <Widget.Stats isLoading={isLoadingHolidays}>
        {today.entries.map((entry, index) => {
          const compactDate =
            itemCount >= 3 && widgetSize === "compact" && isRtl
              ? `${entry.dayFormatted} ${entry.monthName}`
              : entry.weekdayDayMonth;
          const titleText = fitPrioritizedSegments(
            [
              { text: compactDate, required: true },
              ...(index === 0 && today.holidayText
                ? [{ text: today.holidayText }]
                : []),
            ],
            statsBudget,
          );
          return (
            <Widget.Stats.Item
              key={entry.calendar}
              id={`stat-${entry.calendar}`}
              title={directional(titleText)}
              value={numeric(entry.numericFormatted)}
              fraction={entry.dayOfYearFraction}
              color={
                today.isOff
                  ? Color.Red
                  : today.holidayText
                    ? Color.Orange
                    : undefined
              }
              tooltip={entryTooltip(entry, today)}
              actions={entryActions(entry, today.copyText)}
            />
          );
        })}
        {today.entries.length === 1 && (
          <Widget.Stats.Item
            id="stat-year-progress"
            title={directional(
              truncateLogical(copy.yearProgress, isRtl ? 18 : 22),
            )}
            value={numeric(yearPercentText)}
            fraction={primaryEntry.dayOfYearFraction}
            tooltip={directional(
              `${copy.yearProgress}: ${numeric(yearPercentText)} · ${primaryEntry.fullFormatted}`,
            )}
            actions={entryActions(primaryEntry, today.copyText)}
          />
        )}
      </Widget.Stats>
    );
  }

  // Big Hero Day face: NO rings; bottom line always includes weekday + day + month + year.
  if (widgetFace === "hero") {
    const dayMonthYear = `${primaryEntry.dayFormatted} ${primaryEntry.monthName} ${primaryEntry.yearFormatted}`;
    const fullHeroLine = `${primaryEntry.weekday} ${dayMonthYear}`;
    const heroBase =
      fullHeroLine.length <= budgets.heroPrimary ? fullHeroLine : dayMonthYear;
    const heroTitle = fitPrioritizedSegments(
      [{ text: heroBase, required: true }, { text: today.note }],
      budgets.heroPrimary,
    );
    return (
      <Widget.Stats isLoading={isLoadingHolidays}>
        <Widget.Stats.Item
          id="hero-today"
          value={numeric(primaryEntry.dayFormatted)}
          title={directional(heroTitle)}
          tooltip={dayTooltip(today)}
          actions={entryActions(primaryEntry, today.copyText)}
        />
        {today.entries.slice(1).map((entry) => (
          <Widget.Stats.Item
            key={entry.calendar}
            id={`hero-${entry.calendar}`}
            value={numeric(entry.dayFormatted)}
            title={directional(
              truncateLogical(
                `${entry.dayFormatted} ${entry.monthName} ${entry.yearFormatted}`,
                budgets.heroExtra,
              ),
            )}
            tooltip={entryTooltip(entry, today)}
            actions={entryActions(entry, today.copyText)}
          />
        ))}
      </Widget.Stats>
    );
  }

  // 4-Day Tiles face: Widget.Gauges Ring draws a BIG circular frame where Today hosts
  // a live-ticking analog clock SVG (NO digital time!) with a live seconds-sweep bezel,
  // and the next 3 days display oversized bold day glyphs with primary month & year.
  if (widgetFace === "tiles") {
    return (
      <Widget.Gauges
        variant={Widget.Gauges.Variant.Ring}
        isLoading={isLoadingHolidays}
      >
        {tileDays.map(({ day, badgeSvg }, index) => {
          const monthYear = `${day.main.monthName} ${day.main.yearFormatted}`;
          if (index === 0) {
            return (
              <Widget.Gauges.Item
                key={day.id}
                id={day.id}
                icon={{
                  source: buildAnalogClockSvg(clockNow, appearance, day.isOff),
                }}
                fraction={Math.max(0.02, clockNow.getSeconds() / 60)}
                color={day.isOff ? Color.Red : Color.Green}
                value={directional(
                  `${compactWeekdayForTile(day.main, language)} ${day.main.dayFormatted}`,
                )}
                subtitle={directional(monthYear)}
                title={directional(day.main.fullFormatted)}
                tooltip={dayTooltip(day)}
                actions={entryActions(day.main, day.copyText)}
              />
            );
          }

          return (
            <Widget.Gauges.Item
              key={day.id}
              id={day.id}
              icon={{ source: badgeSvg }}
              fraction={day.isOff ? 1 : 0}
              color={day.isOff ? Color.Red : undefined}
              value={directional(compactWeekdayForTile(day.main, language))}
              subtitle={directional(monthYear)}
              title={directional(day.main.fullFormatted)}
              tooltip={dayTooltip(day)}
              actions={entryActions(day.main, day.copyText)}
            />
          );
        })}
      </Widget.Gauges>
    );
  }

  // 7-Day Week face: ONLY green dot for today and red dot for official holidays/weekends.
  // Non-holiday observances stay clean with no yellow/orange icon clutter (details remain in tooltip).
  if (widgetFace === "week") {
    const startJsDay =
      firstDayOfWeek === "sunday"
        ? 0
        : firstDayOfWeek === "monday"
          ? 1
          : firstDayOfWeek === "friday"
            ? 5
            : 6;
    const difference = (todayUtc.getUTCDay() - startJsDay + 7) % 7;
    const weekDays = Array.from({ length: 7 }, (_, index) =>
      getDay(new Date(todayUtc.getTime() + (index - difference) * 86400000)),
    );
    return (
      <Widget.List
        layout={Widget.List.Layout.Rows}
        isLoading={isLoadingHolidays}
      >
        {weekDays.map((day) => {
          const baseTitle = day.isToday
            ? `${copy.today} · ${day.main.dayFormatted} ${day.main.monthName}`
            : day.main.weekdayDayMonth;
          const rowTitle = fitPrioritizedSegments(
            [
              { text: baseTitle, required: true },
              ...(day.note && widgetSize !== "compact"
                ? [{ text: day.note }]
                : []),
            ],
            budgets.week,
          );
          const extraDaysText = day.entries
            .slice(1)
            .map((entry) => entry.dayFormatted)
            .join(" · ");
          return (
            <Widget.List.Item
              key={day.id}
              id={day.id}
              title={directional(rowTitle)}
              accessories={[
                {
                  text: {
                    value: day.isToday
                      ? "●"
                      : day.isOff
                        ? "●"
                        : numeric(extraDaysText || day.main.numericFormatted),
                    color: day.isToday
                      ? Color.Green
                      : day.isOff
                        ? Color.Red
                        : undefined,
                  },
                  tooltip: dayTooltip(day),
                },
              ]}
              actions={entryActions(day.main, day.copyText)}
            />
          );
        })}
      </Widget.List>
    );
  }

  // Multi-Calendar Rows face: preserve LRI/PDI around numeric dates so ۲۰۲۶-۱۲-۲۲ never reverses.
  // When `widgetHideRowAccessories` is enabled, hide right-side details for clean date-only rows.
  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoadingHolidays}>
      {today.entries.map((entry, index) => {
        const titleBudget = hideRowAccessories
          ? Math.max(budgets.rowsTitle, isRtl ? 32 : 40)
          : budgets.rowsTitle;
        const weekdayTrimmed = truncateLogical(
          entry.weekday,
          Math.max(8, titleBudget - entry.numericFormatted.length - 1),
        );
        const rowTitle = directional(
          `${weekdayTrimmed} ${numeric(entry.numericFormatted)}`,
        );
        const accessoryText =
          index === 0 && today.note
            ? truncateLogical(today.note, budgets.rowsAccessory)
            : truncateLogical(
                `${entry.dayFormatted} ${entry.monthName}`,
                Math.min(budgets.rowsAccessory, isRtl ? 22 : 28),
              );
        return (
          <Widget.List.Item
            key={entry.calendar}
            id={`row-${entry.calendar}`}
            title={rowTitle}
            accessories={
              hideRowAccessories
                ? undefined
                : [
                    {
                      text: {
                        value: directional(accessoryText),
                        color:
                          index === 0 && today.note
                            ? today.isOff
                              ? Color.Red
                              : Color.Orange
                            : undefined,
                      },
                      tooltip: entryTooltip(entry, today),
                    },
                  ]
            }
            actions={entryActions(entry, today.copyText)}
          />
        );
      })}
    </Widget.List>
  );
}
