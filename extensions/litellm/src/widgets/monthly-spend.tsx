import { Color, Widget } from "@raycast/api";
import { MONTHLY_PROGRESS_TOOLTIP, monthlyLimit } from "../lib/budget";
import { formatTokens, formatUSD } from "../lib/litellm";
import { useWidgetUsage, WidgetActions } from "../lib/widget";

function budgetColor(fraction: number): Color {
  return fraction > 1 ? Color.Red : fraction >= 0.8 ? Color.Orange : Color.Green;
}

export default function MonthlySpend() {
  const { activity, budget, totals, isStale, staleTooltip, isLoading, refresh } = useWidgetUsage();
  const month = totals?.month;
  const limit = monthlyLimit(budget.data);
  const fraction = month && limit != null && limit > 0 ? month.spend / limit : undefined;
  const remaining =
    month && limit != null
      ? month.spend > limit
        ? `-${formatUSD(month.spend - limit)}`
        : formatUSD(limit - month.spend)
      : undefined;

  return (
    <Widget.Stats isLoading={isLoading} actions={<WidgetActions onRefresh={refresh} />}>
      {activity.error && !month ? (
        <Widget.EmptyState title="Couldn't load usage" subtitle={activity.error.message} />
      ) : (
        <Widget.EmptyState title="No usage yet" subtitle="This month's spend will appear here" />
      )}
      {month && (
        <>
          <Widget.Stats.Item
            title="This Month"
            value={formatUSD(month.spend)}
            fraction={fraction != null ? Math.min(fraction, 1) : undefined}
            color={fraction != null ? budgetColor(fraction) : undefined}
            isStale={isStale}
            tooltip={
              staleTooltip ??
              (fraction != null
                ? `${Math.round(fraction * 100)}% of ${formatUSD(limit!)}. ${MONTHLY_PROGRESS_TOOLTIP}`
                : undefined)
            }
          />
          <Widget.Stats.Item
            title={limit == null ? "Monthly Budget" : month.spend > limit ? "Over Budget" : "Remaining"}
            value={remaining ?? (budget.data ? "No monthly limit" : "—")}
            isStale={isStale || Boolean(budget.error)}
            tooltip={budget.error ? `Budget unavailable: ${budget.error.message}` : undefined}
          />
          <Widget.Stats.Item
            title="Tokens"
            value={formatTokens(month.totalTokens)}
            isStale={isStale}
            tooltip={staleTooltip}
          />
          <Widget.Stats.Item
            title="Requests"
            value={month.apiRequests.toLocaleString()}
            isStale={isStale}
            tooltip={staleTooltip}
          />
        </>
      )}
    </Widget.Stats>
  );
}
