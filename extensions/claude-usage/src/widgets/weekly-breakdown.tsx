import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useClaudeUsage } from "../lib/use-usage";
import { formatTime, hasWeeklyLimit, noLimitsMessage, USAGE_PAGE_URL } from "../lib/usage";

const ROW_COLORS: Record<string, Color> = {
  claude_code: Color.Orange,
  chat: Color.Blue,
  cowork: Color.Purple,
};

export default function WeeklyBreakdown() {
  const { usage, error, isStale, isLoading, revalidate } = useClaudeUsage();
  // Hide products you haven't touched this week; narrow cards only fit the first item or two.
  const rows = (usage?.breakdown ?? []).filter((row) => row.shareOfUsage > 0 || row.percentOfLimit > 0);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Usage on Claude.ai" url={USAGE_PAGE_URL} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load usage" subtitle={error.message} />
      ) : usage && !hasWeeklyLimit(usage) ? (
        <Widget.EmptyState title="No 7-day limit" subtitle={noLimitsMessage(usage, "a 7-day limit to break down")} />
      ) : usage && !usage.hasBreakdown ? (
        <Widget.EmptyState title="Breakdown unavailable" subtitle="Claude didn't report where your 7-day usage went" />
      ) : (
        <Widget.EmptyState title="No usage this week" subtitle="Nothing has counted toward your 7-day limit yet" />
      )}
      {rows.map((row) => (
        <Widget.Stats.Item
          key={row.key}
          id={row.key}
          title={row.title}
          value={`${row.percentOfLimit}%`}
          fraction={Math.min(row.percentOfLimit / 100, 1)}
          color={ROW_COLORS[row.key]}
          isStale={isStale}
          tooltip={`${row.shareOfUsage}% of your usage this week, ${row.percentOfLimit}% of the weekly limit${
            usage ? ` · Updated ${formatTime(usage.fetchedAt)}` : ""
          }`}
        />
      ))}
    </Widget.Stats>
  );
}
