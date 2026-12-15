import { Widget } from "@raycast/api";
import { formatTokens, formatUSD } from "../lib/litellm";
import { useWidgetUsage, WidgetActions } from "../lib/widget";

export default function DailySpend() {
  const { activity, totals, isStale, staleTooltip, isLoading, refresh } = useWidgetUsage();
  const today = totals?.today;

  return (
    <Widget.Stats isLoading={isLoading} actions={<WidgetActions onRefresh={refresh} />}>
      {activity.error && !today ? (
        <Widget.EmptyState title="Couldn't load usage" subtitle={activity.error.message} />
      ) : (
        <Widget.EmptyState title="No usage yet" subtitle="Today's spend will appear here" />
      )}
      {today && (
        <>
          <Widget.Stats.Item title="Today" value={formatUSD(today.spend)} isStale={isStale} tooltip={staleTooltip} />
          <Widget.Stats.Item
            title="Tokens"
            value={formatTokens(today.totalTokens)}
            isStale={isStale}
            tooltip={staleTooltip}
          />
          <Widget.Stats.Item
            title="Requests"
            value={today.apiRequests.toLocaleString()}
            isStale={isStale}
            tooltip={staleTooltip}
          />
        </>
      )}
    </Widget.Stats>
  );
}
