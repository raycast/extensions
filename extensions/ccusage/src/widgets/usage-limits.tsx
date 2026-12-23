import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { upperFirst } from "es-toolkit";
import { useClaudeUsageLimits } from "../hooks/useClaudeUsageLimits";
import { showRemainingUsage } from "../preferences";
import { getLimitRows, getRemainingPercent } from "../utils/limit-rows";
import { formatRelativeTime, formatTimeRemaining } from "../utils/usage-limits-formatter";

// the host draws every gauge in the text color, so only a limit running out gets one
const warningColor = (utilization: number): Color | undefined =>
  utilization >= 90 ? Color.Red : utilization >= 70 ? Color.Yellow : undefined;

// A spend row shows dollars in the ring. The ring must read the same way as the fraction it draws:
// "left" when the ring fills with what remains, the amount spent when it fills with what was used.
const creditValue = (row: ReturnType<typeof getLimitRows>[number], remaining: boolean): string | undefined =>
  remaining ? row.remainingLabel && `${row.remainingLabel} left` : row.valueLabel;

export default function UsageLimits() {
  const { data, error, isLoading, isStale, isRateLimited, isUsageLimitsAvailable, lastFetched, revalidate } =
    useClaudeUsageLimits();
  const remaining = showRemainingUsage();

  const emptyState = isRateLimited
    ? { title: "Rate limited by Anthropic", subtitle: "Usage limits will load after the backoff" }
    : !isUsageLimitsAvailable
      ? { title: "Not signed in to Claude Code", subtitle: "Run claude login to see your usage limits" }
      : { title: "Couldn't load usage limits", subtitle: error?.message };

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Claude Usage"
            icon={Icon.BarChart}
            onAction={() => launchCommand({ name: "ccusage", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {getLimitRows(data).map((row) => {
        const percent = remaining ? getRemainingPercent(row.utilization) : row.utilization;
        return (
          <Widget.Gauges.Item
            key={row.key}
            title={row.label}
            subtitle={upperFirst(
              [
                row.detail,
                row.period && `${row.period} limit`,
                row.resets_at && `resets in ${formatTimeRemaining(row.resets_at)}`,
              ]
                .filter(Boolean)
                .join(" · "),
            )}
            value={creditValue(row, remaining) ?? (remaining ? `${Math.round(percent)}% left` : undefined)}
            fraction={Math.min(1, Math.max(0, percent / 100))}
            color={warningColor(row.utilization)}
            isStale={isStale}
            tooltip={isStale ? `Updated ${formatRelativeTime(lastFetched)}` : undefined}
          />
        );
      })}
      <Widget.EmptyState {...emptyState} />
    </Widget.Gauges>
  );
}
