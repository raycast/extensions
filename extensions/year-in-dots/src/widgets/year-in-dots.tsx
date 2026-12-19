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
  buildYearDots,
  formatDays,
  formatWeekRemainder,
  formatPercent,
  formatWeekLabel,
  formatWeekNumber,
  formatWeekStarts,
  formatYearSummary,
  getCalendarMetrics,
} from "../lib/date-progress";
import { buildMonthDotIcon, buildQuarterDotIcon } from "../lib/dot-matrix-svg";
import { getWeekStandard } from "../lib/preferences";

async function openDetailView() {
  await launchCommand({ name: "year-in-dots-detail", type: LaunchType.UserInitiated });
}

// Keep each tile's value on the lower line of the two-line title area.
function metricTitle(value: string): string {
  return `\u2028${value}`;
}

export default function YearInDotsWidget() {
  const { now, refresh } = useLocalDate();
  const weekStandard = getWeekStandard();

  const metrics = getCalendarMetrics(now, weekStandard);
  const yearPercent = formatPercent(metrics.yearFraction);
  const summary = formatYearSummary(metrics);
  const weekDescription = `${weekStandard.toUpperCase()} Week ${metrics.weekNumber} of ${metrics.totalWeeks} (${metrics.weekYear})`;
  const weekStarts = formatWeekStarts(metrics);
  const daysLeft = formatDays(metrics.daysRemaining);
  const quarterDetails = `Q${metrics.quarter} ${metrics.year} · Day ${metrics.quarterDay} of ${metrics.quarterTotalDays}`;

  const yearMiniIcon = buildMonthDotIcon(metrics.month);
  const quarterMiniIcon = buildQuarterDotIcon(metrics.quarter);

  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <Action title="View Calendar" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
          <Action.CopyToClipboard title="Copy Year Summary" content={summary} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Year in Dots" subtitle="Open to see your year in dots." />

      <Widget.List.Item
        id="year"
        title={metricTitle(buildYearDots(metrics.yearFraction))}
        subtitle={String(metrics.year)}
        icon={{
          value: { source: yearMiniIcon },
          tooltip: summary,
        }}
        accessories={[
          {
            text: { value: yearPercent, color: Color.PrimaryText },
            tooltip: `Day ${metrics.dayOfYear} of ${metrics.totalDays} · ${metrics.daysRemaining}d left · ${formatWeekNumber(metrics)} · Q${metrics.quarter}`,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Calendar" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard title="Copy Year Summary" content={summary} />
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
          tooltip: `${metrics.dateLabel}, ${metrics.year}`,
        }}
        accessories={[
          {
            text: `${metrics.daysRemaining}d left`,
            tooltip: `${daysLeft} remaining in ${metrics.year}`,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Calendar" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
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
        subtitle={formatWeekLabel(metrics)}
        icon={{
          value: { source: Icon.Clock, tintColor: Color.Purple },
          tooltip: weekDescription,
        }}
        accessories={[
          {
            text: formatWeekRemainder(metrics),
            tooltip: weekStarts,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="View Calendar" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard title="Copy Week Number" content={`${weekDescription} · ${weekStarts}`} />
          </ActionPanel>
        }
      />

      <Widget.List.Item
        id="quarter"
        title={metricTitle(`Q${metrics.quarter} · ${metrics.quarterDay} / ${metrics.quarterTotalDays}`)}
        subtitle="Quarter"
        icon={{
          value: { source: quarterMiniIcon },
          tooltip: quarterDetails,
        }}
        actions={
          <ActionPanel>
            <Action title="View Calendar" icon={Icon.AppWindowGrid3x3} onAction={openDetailView} />
            <Action.CopyToClipboard title="Copy Quarter Details" content={quarterDetails} />
          </ActionPanel>
        }
      />
    </Widget.List>
  );
}
