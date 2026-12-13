import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useLocalDate } from "../hooks/use-local-date";
import {
  buildDotBar,
  formatChineseYearSummary,
  formatDays,
  formatPercent,
  formatWeekNumber,
  formatWeekStarts,
  formatYearSummary,
  getYearProgressMetrics,
} from "../lib/date-progress";
import { buildMiniDotMatrixIcon, buildQuarterDotIcon } from "../lib/dot-matrix-svg";
import { getParsedPreferences } from "../lib/preferences";

async function openDetailView() {
  await launchCommand({ name: "year-progress-detail", type: LaunchType.UserInitiated });
}

// Keep each tile's value on the lower line of the two-line title area.
function metricTitle(value: string): string {
  return `\u2028${value}`;
}

export default function YearProgressWidget() {
  const { now, refresh } = useLocalDate();
  const { dotCount, decimalPlaces, weekStandard } = getParsedPreferences();

  const metrics = getYearProgressMetrics(now, weekStandard);
  const yearPercent = formatPercent(metrics.yearFraction, decimalPlaces);
  const quarterPercent = formatPercent(metrics.quarterFraction, decimalPlaces);
  const dotBar = [...buildDotBar(metrics.yearFraction, dotCount)].join("\u200a");
  const summaryEn = formatYearSummary(metrics, decimalPlaces);
  const summaryZh = formatChineseYearSummary(metrics, decimalPlaces);
  const weekDescription = `${weekStandard.toUpperCase()} Week ${metrics.weekNumber} of ${metrics.totalWeeks} (${metrics.weekYear})`;
  const weekStarts = formatWeekStarts(metrics);
  const daysLeft = formatDays(metrics.daysRemaining);
  const quarterDaysLeft = formatDays(metrics.quarterDaysRemaining);

  const yearMiniIcon = buildMiniDotMatrixIcon(metrics.yearFraction);
  const quarterMiniIcon = buildQuarterDotIcon(metrics.quarter);

  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <Action title="View Year Progress" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
          <Action.CopyToClipboard title="Copy Year Summary" content={summaryEn} />
          <Action.CopyToClipboard title="Copy Year Summary in Chinese" content={summaryZh} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Year Progress" subtitle="Open to see your year in dots." />

      <Widget.List.Item
        id="year"
        title={metricTitle(dotBar)}
        subtitle={String(metrics.year)}
        icon={{
          value: { source: yearMiniIcon },
          tooltip: summaryEn,
        }}
        accessories={[
          {
            text: { value: yearPercent, color: Color.PrimaryText },
            tooltip: `Day ${metrics.dayOfYear} of ${metrics.totalDays} · ${metrics.daysRemaining}d left · ${formatWeekNumber(metrics)} · Q${metrics.quarter}`,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Year Progress" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard title="Copy Year Summary" content={summaryEn} />
            <Action.CopyToClipboard title="Copy Year Summary in Chinese" content={summaryZh} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />

      <Widget.List.Item
        id="day"
        title={metricTitle(`${metrics.dayOfYear} / ${metrics.totalDays}`)}
        subtitle="Day"
        icon={{
          value: { source: Icon.Calendar, tintColor: Color.Blue },
          tooltip: `${metrics.monthName} ${metrics.dayOfMonth}, ${metrics.year}`,
        }}
        accessories={[
          {
            text: `${metrics.daysRemaining}d left`,
            tooltip: `${daysLeft} remaining in ${metrics.year}`,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Year Progress" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard
              title="Copy Day of Year"
              content={`Day ${metrics.dayOfYear} of ${metrics.totalDays} (${daysLeft} left in ${metrics.year})`}
            />
          </ActionPanel>
        }
      />

      <Widget.List.Item
        id="week"
        title={metricTitle(`${metrics.weekNumber} / ${metrics.totalWeeks}`)}
        subtitle="Week"
        icon={{
          value: { source: Icon.Clock, tintColor: Color.Purple },
          tooltip: weekDescription,
        }}
        accessories={[
          {
            text: `${metrics.weeksRemaining}w left`,
            tooltip: weekStarts,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Year Progress" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard title="Copy Week Progress" content={`${weekDescription} · ${weekStarts}`} />
          </ActionPanel>
        }
      />

      <Widget.List.Item
        id="quarter"
        title={metricTitle(`Q${metrics.quarter} · ${quarterPercent}`)}
        subtitle="Quarter"
        icon={{
          value: { source: quarterMiniIcon },
          tooltip: `Q${metrics.quarter}: Day ${metrics.quarterDay} of ${metrics.quarterTotalDays}`,
        }}
        accessories={[
          {
            text: `${metrics.quarterDaysRemaining}d left`,
            tooltip: `${quarterDaysLeft} remaining in Q${metrics.quarter}`,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Year Progress" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard
              title="Copy Quarter Progress"
              content={`Q${metrics.quarter} ${metrics.year}: ${quarterPercent} (${quarterDaysLeft} left)`}
            />
          </ActionPanel>
        }
      />
    </Widget.List>
  );
}
