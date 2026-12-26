import {
  Detail,
  List,
  ActionPanel,
  Action,
  Icon,
  Keyboard,
  Color,
  LocalStorage,
  environment,
  showToast,
  Toast,
  Clipboard,
  getPreferenceValues,
  openExtensionPreferences,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { useState, useMemo, useEffect } from "react";
import {
  AppLanguage,
  AppTheme,
  CalendarSlot,
  CalendarSystem,
  CardFont,
  CountryCode,
  NumeralStyle,
  ResolvedTheme,
  WeekendPreset,
  buildCopyFormatVariants,
  escapeXml,
  getHolidaysForMultiDate,
  getLocalTodayUtcNoon,
  getLocalizedDateEntry,
  getSeasonalPalette,
  getUiStrings,
  isWeekendJsDay,
  resolveCardFontFamily,
  resolveEffectiveTheme,
  sanitizeCalendarSlot,
  sanitizeCalendarSystem,
  sanitizeCardFont,
  sanitizeCountryCode,
  sanitizeHijriOffset,
  sanitizeLanguage,
  sanitizeNumeralStyle,
  sanitizeTheme,
  sanitizeWeekendPreset,
  toSvgDataUri,
} from "./utils/date";
import { holidayYearsForWindow, useHolidaySync } from "./utils/holiday-cache";

type TodayViewMode = "list" | "cards";
type TodayViewPref = "remember" | TodayViewMode;

const TODAY_VIEW_STORAGE_KEY = "today-command-view-mode-v1";

interface Preferences {
  language?: AppLanguage;
  numeralStyle?: NumeralStyle;
  theme?: AppTheme;
  cardFont?: CardFont;
  primaryCalendar?: CalendarSystem;
  secondaryCalendar?: CalendarSlot;
  tertiaryCalendar?: CalendarSlot;
  weekendDays?: WeekendPreset;
  holidayCountry?: CountryCode;
  enableOnlineHolidaySync?: boolean;
  hijriOffset?: string;
  defaultTodayView?: TodayViewPref;
}

function getActiveCalendars(
  primary: CalendarSystem,
  secondary: CalendarSlot,
  tertiary: CalendarSlot,
): CalendarSystem[] {
  const list: CalendarSystem[] = [primary];
  if (secondary !== "none" && !list.includes(secondary)) list.push(secondary);
  if (tertiary !== "none" && !list.includes(tertiary)) list.push(tertiary);
  return list;
}

function buildTagBadgeSvg(
  label: string,
  cal: CalendarSystem,
  resolvedTheme: ResolvedTheme,
  isOff: boolean,
  fontFamily: string,
): string {
  const isLight = resolvedTheme === "light" || resolvedTheme === "classic";
  const lightPalette: Record<
    CalendarSystem,
    { bg: string; border: string; text: string }
  > = {
    persian: { bg: "#ecfdf5", border: "#10b981", text: "#047857" },
    islamic: { bg: "#f5f3ff", border: "#8b5cf6", text: "#6d28d9" },
    gregorian: { bg: "#eff6ff", border: "#3b82f6", text: "#1d4ed8" },
  };
  const darkPalette: Record<
    CalendarSystem,
    { bg: string; border: string; text: string }
  > = {
    persian: { bg: "#0f2b22", border: "#10b981", text: "#6ee7b7" },
    islamic: { bg: "#1e1633", border: "#a855f7", text: "#d8b4fe" },
    gregorian: { bg: "#121e33", border: "#3b82f6", text: "#93c5fd" },
  };
  const pal = isOff
    ? isLight
      ? { bg: "#fff1f2", border: "#ef4444", text: "#dc2626" }
      : { bg: "#2d151d", border: "#ef4444", text: "#fca5a5" }
    : isLight
      ? lightPalette[cal]
      : darkPalette[cal];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect x="3" y="3" width="58" height="58" rx="16" fill="${pal.bg}" stroke="${pal.border}" stroke-width="2.5"/>
  <text x="32" y="42" text-anchor="middle" font-family="${fontFamily}" font-size="24" font-weight="800" fill="${pal.text}">${escapeXml(label)}</text>
</svg>`;
  return toSvgDataUri(svg);
}

function buildTodayCardsSvg(
  entries: ReturnType<typeof getLocalizedDateEntry>[],
  resolvedTheme: ResolvedTheme,
  language: AppLanguage,
  seasonBg: string,
  seasonBorder: string,
  seasonAccent: string,
  holidayLine: string,
  isOff: boolean,
  fontFamily: string,
): string {
  const isClassic = resolvedTheme === "classic";
  const isLight = resolvedTheme === "light" || isClassic;
  const isRtl = language !== "en";
  const cardH = 92;
  const gap = 10;
  const cardsStartY = 4;
  const footerH = holidayLine ? 38 : 0;
  const totalH =
    cardsStartY +
    entries.length * cardH +
    Math.max(0, entries.length - 1) * gap +
    footerH +
    8;

  const palettes: Record<
    CalendarSystem,
    {
      bg: string;
      border: string;
      accent: string;
      chipBg: string;
      chipStroke: string;
      text: string;
    }
  > = isClassic
    ? {
        persian: {
          bg: seasonBg,
          border: isOff ? "#ef4444" : seasonBorder,
          accent: seasonAccent,
          chipBg: "#ffffff",
          chipStroke: seasonBorder,
          text: "#18181b",
        },
        islamic: {
          bg: seasonBg,
          border: isOff ? "#ef4444" : seasonBorder,
          accent: seasonAccent,
          chipBg: "#ffffff",
          chipStroke: seasonBorder,
          text: "#18181b",
        },
        gregorian: {
          bg: seasonBg,
          border: isOff ? "#ef4444" : seasonBorder,
          accent: seasonAccent,
          chipBg: "#ffffff",
          chipStroke: seasonBorder,
          text: "#18181b",
        },
      }
    : isLight
      ? {
          persian: {
            bg: "#fcfbf7",
            border: isOff ? "#ef4444" : "#10b981",
            accent: "#059669",
            chipBg: "#ecfdf5",
            chipStroke: "#6ee7b7",
            text: "#18181b",
          },
          islamic: {
            bg: "#fcfbf7",
            border: isOff ? "#ef4444" : "#8b5cf6",
            accent: "#6d28d9",
            chipBg: "#f5f3ff",
            chipStroke: "#c4b5fd",
            text: "#18181b",
          },
          gregorian: {
            bg: "#fcfbf7",
            border: isOff ? "#ef4444" : "#3b82f6",
            accent: "#1d4ed8",
            chipBg: "#eff6ff",
            chipStroke: "#93c5fd",
            text: "#18181b",
          },
        }
      : {
          persian: {
            bg: "#0f231e",
            border: isOff ? "#ef4444" : "#10b981",
            accent: "#34d399",
            chipBg: "#131922",
            chipStroke: "#1f3b34",
            text: "#ffffff",
          },
          islamic: {
            bg: "#1a142d",
            border: isOff ? "#ef4444" : "#a855f7",
            accent: "#c084fc",
            chipBg: "#131922",
            chipStroke: "#31244f",
            text: "#ffffff",
          },
          gregorian: {
            bg: "#111c30",
            border: isOff ? "#ef4444" : "#3b82f6",
            accent: "#60a5fa",
            chipBg: "#131922",
            chipStroke: "#1e3a5f",
            text: "#ffffff",
          },
        };

  const cards = entries
    .map((entry, idx) => {
      const y = cardsStartY + idx * (cardH + gap);
      const pal = palettes[entry.calendar];
      const chipX = isRtl ? 20 : 458;
      const textX = isRtl ? 592 : 24;
      const dirAttr = isRtl ? 'direction="rtl"' : 'direction="ltr"';
      return `<g>
        <rect x="2" y="${y}" width="612" height="${cardH}" rx="15" fill="${pal.bg}" stroke="${pal.border}" stroke-width="1.6"/>
        <rect x="${chipX}" y="${y + 18}" width="136" height="28" rx="8" fill="${pal.chipBg}" stroke="${pal.chipStroke}" stroke-width="1"/>
        <text x="${chipX + 68}" y="${y + 37}" text-anchor="middle" font-family="${fontFamily}" font-size="13" font-weight="700" fill="${pal.text}">${escapeXml(entry.numericFormatted)}</text>
        <text x="${textX}" y="${y + 35}" text-anchor="start" ${dirAttr} font-family="${fontFamily}" font-size="12" font-weight="700" fill="${pal.accent}">${escapeXml(entry.label)}</text>
        <text x="${textX}" y="${y + 66}" text-anchor="start" ${dirAttr} font-family="${fontFamily}" font-size="21" font-weight="800" fill="${pal.text}">${escapeXml(entry.fullFormatted)}</text>
      </g>`;
    })
    .join("");

  const footerY = cardsStartY + entries.length * (cardH + gap);
  const footerSvg = holidayLine
    ? `<rect x="2" y="${footerY}" width="612" height="30" rx="10" fill="${isLight ? "#fff1f2" : "#2d151d"}" stroke="#ef4444" stroke-opacity="0.5" stroke-width="1"/>
       <text x="308" y="${footerY + 20}" text-anchor="middle" ${isRtl ? 'direction="rtl"' : 'direction="ltr"'} font-family="${fontFamily}" font-size="12" font-weight="700" fill="${isLight ? "#be123c" : "#fda4af"}">${escapeXml(holidayLine)}</text>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="616" height="${totalH}" viewBox="0 0 616 ${totalH}">${cards}${footerSvg}</svg>`;
  return toSvgDataUri(svg);
}

export default function Command() {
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
  const weekendDays: WeekendPreset = sanitizeWeekendPreset(prefs.weekendDays);
  const holidayCountry: CountryCode = sanitizeCountryCode(prefs.holidayCountry);
  const hijriOffset = sanitizeHijriOffset(prefs.hijriOffset);
  const defaultViewPref: TodayViewPref =
    prefs.defaultTodayView === "list" || prefs.defaultTodayView === "cards"
      ? prefs.defaultTodayView
      : "remember";

  const copy = getUiStrings(language);
  const [view, setView] = useState<TodayViewMode>(
    defaultViewPref === "cards" ? "cards" : "list",
  );
  const [now] = useState(() => getLocalTodayUtcNoon());
  const { holidays: extraHolidays } = useHolidaySync(
    holidayCountry,
    Boolean(prefs.enableOnlineHolidaySync),
    holidayYearsForWindow(now),
  );

  useEffect(() => {
    if (defaultViewPref !== "remember") {
      setView(defaultViewPref);
      return;
    }
    let mounted = true;
    LocalStorage.getItem<string>(TODAY_VIEW_STORAGE_KEY).then((saved) => {
      if (mounted && (saved === "list" || saved === "cards")) {
        setView(saved);
      }
    });
    return () => {
      mounted = false;
    };
  }, [defaultViewPref]);

  const changeView = (next: TodayViewMode) => {
    setView(next);
    if (defaultViewPref === "remember") {
      LocalStorage.setItem(TODAY_VIEW_STORAGE_KEY, next).catch(() => {});
    }
  };

  const activeCalendars = useMemo(
    () =>
      getActiveCalendars(primaryCalendar, secondaryCalendar, tertiaryCalendar),
    [primaryCalendar, secondaryCalendar, tertiaryCalendar],
  );

  const entries = useMemo(
    () =>
      activeCalendars.map((cal, idx) =>
        getLocalizedDateEntry(
          cal,
          now,
          language,
          hijriOffset,
          numeralStyle === "calendar" || idx === 0 ? numeralStyle : "auto",
        ),
      ),
    [activeCalendars, now, language, hijriOffset, numeralStyle],
  );

  const todayHolidays = useMemo(
    () =>
      getHolidaysForMultiDate(now, holidayCountry, hijriOffset, extraHolidays),
    [now, holidayCountry, hijriOffset, extraHolidays],
  );
  const isOff =
    todayHolidays.some((h) => h.isHoliday) ||
    isWeekendJsDay(now.getUTCDay(), weekendDays);
  const holidayLine = todayHolidays.map((h) => h.title).join(" · ");
  const palette = getSeasonalPalette(
    primaryCalendar,
    entries[0].monthNumber,
    now,
  );

  const combinedCopy = entries.map((e) => e.numericFormatted).join(" | ");
  const combinedFull = entries.map((e) => e.fullFormatted).join("\n");

  const handleCopy = async (text: string, title: string) => {
    await Clipboard.copy(text);
    await showToast({
      style: Toast.Style.Success,
      title: copy.copied,
      message: title,
    });
  };

  const sharedActions = (
    <ActionPanel.Section title={copy.viewAndPrefs}>
      <Action
        title={view === "list" ? copy.switchToCards : copy.switchToList}
        icon={view === "list" ? Icon.Sidebar : Icon.List}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "d" },
          Windows: { modifiers: ["ctrl"], key: "d" },
        }}
        onAction={() => changeView(view === "list" ? "cards" : "list")}
      />
      <Action
        title={copy.openCalendar}
        icon={Icon.Calendar}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "m" },
          Windows: { modifiers: ["ctrl"], key: "m" },
        }}
        onAction={() =>
          launchCommand({
            name: "calendar-view",
            type: LaunchType.UserInitiated,
          })
        }
      />
      <Action
        title={copy.extensionPrefs}
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </ActionPanel.Section>
  );

  const renderCopyFormatsSubmenu = (
    cal: CalendarSystem,
    style: NumeralStyle,
  ) => (
    <ActionPanel.Submenu
      title={copy.copyFormats}
      icon={Icon.CopyClipboard}
      shortcut={Keyboard.Shortcut.Common.Copy}
    >
      {buildCopyFormatVariants(cal, now, language, hijriOffset, style).map(
        (variant) => (
          <Action
            key={variant.id}
            title={`${variant.label} (${variant.value})`}
            icon={Icon.Clipboard}
            onAction={() => handleCopy(variant.value, variant.value)}
          />
        ),
      )}
    </ActionPanel.Submenu>
  );

  if (view === "cards") {
    const uri = buildTodayCardsSvg(
      entries,
      resolvedTheme,
      language,
      palette.cardBg,
      palette.cardBorder,
      palette.accentHex,
      holidayLine,
      isOff,
      fontFamily,
    );
    return (
      <Detail
        markdown={`![Today](${uri})`}
        navigationTitle={
          holidayLine ? `${copy.todayTitle} — ${holidayLine}` : copy.todayTitle
        }
        actions={
          <ActionPanel>
            <ActionPanel.Section title={copy.copy}>
              {entries.map((entry) => (
                <Action
                  key={entry.calendar}
                  title={`${copy.copyNumeric} ${entry.label} (${entry.numericFormatted})`}
                  icon={Icon.Clipboard}
                  onAction={() =>
                    handleCopy(entry.numericFormatted, entry.numericFormatted)
                  }
                />
              ))}
              <Action
                title={copy.copyAll}
                icon={Icon.Document}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={() => handleCopy(combinedCopy, combinedCopy)}
              />
              {renderCopyFormatsSubmenu(primaryCalendar, numeralStyle)}
            </ActionPanel.Section>
            {sharedActions}
          </ActionPanel>
        }
      />
    );
  }

  const colorMap: Record<CalendarSystem, Color> = {
    persian: Color.Green,
    islamic: Color.Purple,
    gregorian: Color.Blue,
  };

  return (
    <List
      navigationTitle={
        holidayLine ? `${copy.todayTitle} — ${holidayLine}` : copy.todayTitle
      }
      searchBarPlaceholder={copy.todaySearchPlaceholder}
    >
      {entries.map((entry) => (
        <List.Item
          key={entry.calendar}
          id={entry.calendar}
          title={entry.fullFormatted}
          subtitle={holidayLine || entry.label}
          icon={{
            source: buildTagBadgeSvg(
              entry.dayFormatted,
              entry.calendar,
              resolvedTheme,
              isOff,
              fontFamily,
            ),
          }}
          keywords={[
            entry.label,
            entry.monthName,
            entry.numericFormatted,
            entry.weekday,
            holidayLine,
          ]}
          accessories={[
            {
              tag: {
                value: entry.numericFormatted,
                color: isOff ? Color.Red : colorMap[entry.calendar],
              },
            },
          ]}
          actions={
            <ActionPanel>
              <ActionPanel.Section title={entry.label}>
                <Action
                  title={`${copy.copyNumeric} (${entry.numericFormatted})`}
                  icon={Icon.Clipboard}
                  onAction={() =>
                    handleCopy(entry.numericFormatted, entry.numericFormatted)
                  }
                />
                <Action
                  title={`${copy.copyFull} (${entry.fullFormatted})`}
                  icon={Icon.Document}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "f" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                  }}
                  onAction={() =>
                    handleCopy(entry.fullFormatted, entry.fullFormatted)
                  }
                />
                <Action.Paste
                  title={`${copy.quickPaste} (${entry.numericFormatted})`}
                  content={entry.numericFormatted}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "v" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "v" },
                  }}
                />
                {renderCopyFormatsSubmenu(
                  entry.calendar,
                  numeralStyle === "calendar" ||
                    entry.calendar === primaryCalendar
                    ? numeralStyle
                    : "auto",
                )}
              </ActionPanel.Section>
              {sharedActions}
            </ActionPanel>
          }
        />
      ))}

      {entries.length > 1 && (
        <List.Item
          id="combined-dates"
          title={copy.copyAll}
          subtitle={combinedCopy}
          icon={{
            source: buildTagBadgeSvg(
              `${entries.length}×`,
              primaryCalendar,
              resolvedTheme,
              false,
              fontFamily,
            ),
          }}
          accessories={[{ tag: { value: combinedCopy, color: Color.Orange } }]}
          actions={
            <ActionPanel>
              <Action
                title={copy.copyNumeric}
                icon={Icon.Clipboard}
                onAction={() => handleCopy(combinedCopy, combinedCopy)}
              />
              <Action
                title={copy.copyMultiLine}
                icon={Icon.Document}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={() => handleCopy(combinedFull, copy.todayTitle)}
              />
              {sharedActions}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
