import { Action, ActionPanel, Color, getPreferenceValues, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction } from "../lib/actions";
import { ACCENT_COLOR, getGaugePrayerIcon, getMoonPhaseIcon } from "../lib/theme";
import { useHijriState } from "../lib/use-hijri-state";

export default function HijriMoonWidget() {
  const state = useHijriState();
  const widgetPrefs = getPreferenceValues<Preferences.Widgets.HijriMoon>();
  const usePagesLayout = widgetPrefs.layout === "pages";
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

  const moonTooltip = `${hijriTitleWithEra} · ${gregorianSubtitle} · ${moonPhase.name} · Day ${parts.day} of ${monthLength}`;
  const milestoneTooltip = `${milestone.daysLabel} · ${milestone.untilLabel}`;
  const milestoneCopy = `${milestone.daysLabel} ${milestone.untilLabel}`;

  const sharedActions = (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy Hijri Date" content={hijriTitleWithEra} />
      <OpenTodayCommandAction />
      <Action.CopyToClipboard title="Copy Full Date" content={`${hijriTitleWithEra} — ${gregorianSubtitle}`} />
      <OpenPreferencesAction />
    </ActionPanel>
  );

  const hijriItemActions = (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy Hijri Date" content={hijriTitleWithEra} />
      <Action.CopyToClipboard title="Copy Full Date" content={`${hijriTitleWithEra} — ${gregorianSubtitle}`} />
      <OpenTodayCommandAction />
      <OpenPreferencesAction />
    </ActionPanel>
  );

  const milestoneItemActions = (
    <ActionPanel>
      <Action.CopyToClipboard title="Copy Countdown" content={milestoneCopy} />
      <Action.CopyToClipboard title="Copy Hijri Date" content={hijriTitleWithEra} />
      <OpenTodayCommandAction />
      <OpenPreferencesAction />
    </ActionPanel>
  );

  if (usePagesLayout) {
    return (
      <Widget.Stats isLoading={false} actions={sharedActions}>
        <Widget.EmptyState title="Hijri calendar unavailable" subtitle="Press ↵ to open prayer times" />
        <Widget.Stats.Item
          id="hijri-month"
          value={hijriTitle}
          title={gregorianSubtitle}
          fraction={moonPhase.fraction}
          color={ACCENT_COLOR}
          tooltip={moonTooltip}
          actions={hijriItemActions}
        />
        <Widget.Stats.Item
          id="ramadan-countdown"
          value={milestone.daysLabel}
          title={milestone.untilLabel}
          fraction={milestone.fraction}
          color={Color.PrimaryText}
          tooltip={milestoneTooltip}
          actions={milestoneItemActions}
        />
      </Widget.Stats>
    );
  }

  return (
    <Widget.Gauges variant="ring" isLoading={false} actions={sharedActions}>
      <Widget.EmptyState title="Hijri calendar unavailable" subtitle="Press ↵ to open prayer times" />
      <Widget.Gauges.Item
        id="hijri-month"
        title={hijriShortTitle}
        value={hijriShortTitle}
        subtitle={gregorianCompactDate}
        fraction={moonPhase.fraction}
        color={ACCENT_COLOR}
        icon={getMoonPhaseIcon(moonPhase.id)}
        tooltip={moonTooltip}
        actions={hijriItemActions}
      />
      <Widget.Gauges.Item
        id="ramadan-countdown"
        title={milestone.untilLabel}
        value={milestone.daysLabel}
        subtitle={milestone.untilLabel}
        fraction={milestone.fraction}
        color={Color.PrimaryText}
        icon={getGaugePrayerIcon("isha")}
        tooltip={milestoneTooltip}
        actions={milestoneItemActions}
      />
    </Widget.Gauges>
  );
}
