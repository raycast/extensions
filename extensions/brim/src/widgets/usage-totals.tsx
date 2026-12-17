import { Widget } from "@raycast/api";
import { useReportWidget } from "../components/WidgetParts";
import { formatCost, formatTokens } from "../utils/data-formatter";
import { currentTotals } from "../utils/widget-data";

export default function UsageTotals() {
  const { data, error, isLoading, emptyState, actions } = useReportWidget();
  const totals = data?.daily?.length ? currentTotals(data) : undefined;
  const isStale = error !== undefined;
  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {emptyState("No Usage Yet", "Use Claude Code to see its tokens and cost")}
      {totals && (
        <>
          <Widget.Stats.Item title="Today est." value={formatCost(totals.today.cost)} isStale={isStale} />
          <Widget.Stats.Item title="This Week est." value={formatCost(totals.week.cost)} isStale={isStale} />
          <Widget.Stats.Item title="This Month est." value={formatCost(totals.month.cost)} isStale={isStale} />
          <Widget.Stats.Item title="Tokens Today" value={formatTokens(totals.today.tokens)} isStale={isStale} />
        </>
      )}
    </Widget.Stats>
  );
}
