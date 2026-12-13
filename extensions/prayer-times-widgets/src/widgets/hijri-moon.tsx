import { Action, ActionPanel, Color, getPreferenceValues, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction } from "../lib/actions";
import { localizeDigits } from "../lib/format";
import { getStrings } from "../lib/i18n";
import { joinDisplayParts, rtlDisplay } from "../lib/rtl";
import { ACCENT_COLOR, getGaugePrayerIcon, getMoonPhaseIcon } from "../lib/theme";
import { useHijriState } from "../lib/use-hijri-state";

interface HijriMoonPreferences {
  layout?: string;
}

export default function HijriMoonWidget() {
  const state = useHijriState();
  const widgetPrefs = getPreferenceValues<HijriMoonPreferences>();
  const usePagesLayout = widgetPrefs.layout === "pages";
  const { language, arabicNumerals } = state.settings;
  const strings = getStrings(language);
  const {
    hijriTitle,
    hijriShortTitle,
    hijriTitleWithEra,
    gregorianSubtitle,
    gregorianCompactDate,
    parts,
    monthLength,
    moonPhase,
    milestone,
  } = state.display;

  const dayOfMonthLabel =
    language === "ar"
      ? localizeDigits(`اليوم ${parts.day} من ${monthLength}`, language, arabicNumerals)
      : `Day ${parts.day} of ${monthLength}`;

  const moonTooltip = joinDisplayParts(
    [hijriTitleWithEra, gregorianSubtitle, moonPhase.name, dayOfMonthLabel],
    " · ",
    language,
  );
  const milestoneTooltip = joinDisplayParts([milestone.daysLabel, milestone.untilLabel], " · ", language);
  const milestoneCopy = `${milestone.daysLabel} ${milestone.untilLabel}`;
  const copyMilestoneTitle = language === "ar" ? "نسخ المتبقي على رمضان" : "Copy Countdown";

  const sharedActions = (
    <ActionPanel>
      <Action.CopyToClipboard title={strings.copyHijriDate} content={hijriTitleWithEra} />
      <OpenTodayCommandAction language={language} />
      <Action.CopyToClipboard title={strings.copyFullDate} content={`${hijriTitleWithEra} — ${gregorianSubtitle}`} />
      <OpenPreferencesAction language={language} />
    </ActionPanel>
  );

  const hijriItemActions = (
    <ActionPanel>
      <Action.CopyToClipboard title={strings.copyHijriDate} content={hijriTitleWithEra} />
      <Action.CopyToClipboard title={strings.copyFullDate} content={`${hijriTitleWithEra} — ${gregorianSubtitle}`} />
      <OpenTodayCommandAction language={language} />
      <OpenPreferencesAction language={language} />
    </ActionPanel>
  );

  const milestoneItemActions = (
    <ActionPanel>
      <Action.CopyToClipboard title={copyMilestoneTitle} content={milestoneCopy} />
      <Action.CopyToClipboard title={strings.copyHijriDate} content={hijriTitleWithEra} />
      <OpenTodayCommandAction language={language} />
      <OpenPreferencesAction language={language} />
    </ActionPanel>
  );

  if (usePagesLayout) {
    return (
      <Widget.Stats isLoading={false} actions={sharedActions}>
        <Widget.Stats.Item
          id="hijri-month"
          value={rtlDisplay(hijriTitle, language)}
          title={rtlDisplay(gregorianSubtitle, language)}
          fraction={moonPhase.fraction}
          color={ACCENT_COLOR}
          tooltip={moonTooltip}
          actions={hijriItemActions}
        />
        <Widget.Stats.Item
          id="ramadan-countdown"
          value={rtlDisplay(milestone.daysLabel, language)}
          title={rtlDisplay(milestone.untilLabel, language)}
          fraction={milestone.fraction}
          color={Color.PrimaryText}
          tooltip={milestoneTooltip}
          actions={milestoneItemActions}
        />
      </Widget.Stats>
    );
  }

  // Default: Widget.Gauges (ring) with live moon phase icon + crescent icon inside two separate rings.
  // Uses compact date labels ("4 رجب" / "13 ديسمبر") so both gauges stay readable even at 1/3 width (4 units).
  return (
    <Widget.Gauges variant="ring" isLoading={false} actions={sharedActions}>
      <Widget.Gauges.Item
        id="hijri-month"
        title={rtlDisplay(hijriShortTitle, language)}
        value={rtlDisplay(hijriShortTitle, language)}
        subtitle={rtlDisplay(gregorianCompactDate, language)}
        fraction={moonPhase.fraction}
        color={ACCENT_COLOR}
        icon={getMoonPhaseIcon(moonPhase.id)}
        tooltip={moonTooltip}
        actions={hijriItemActions}
      />
      <Widget.Gauges.Item
        id="ramadan-countdown"
        title={rtlDisplay(milestone.untilLabel, language)}
        value={rtlDisplay(milestone.daysLabel, language)}
        subtitle={rtlDisplay(milestone.untilLabel, language)}
        fraction={milestone.fraction}
        color={Color.PrimaryText}
        icon={getGaugePrayerIcon("isha")}
        tooltip={milestoneTooltip}
        actions={milestoneItemActions}
      />
    </Widget.Gauges>
  );
}
