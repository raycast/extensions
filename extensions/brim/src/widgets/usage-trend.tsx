import { Color, Widget } from "@raycast/api";
import { useReportWidget } from "../components/WidgetParts";
import { formatCost, formatTokens } from "../utils/data-formatter";
import { dailyTotals } from "../utils/widget-data";

const DAYS = 30;

export default function UsageTrend() {
  const { data, isLoading, emptyState, actions } = useReportWidget();
  const days = data?.daily?.length ? dailyTotals(data, DAYS) : [];
  const costs = days.map(({ cost }) => cost);
  const tokens = days.map(({ tokens }) => tokens);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      {emptyState("No Usage Yet", "Use Claude Code to see its trend")}
      {days.length > 0 && (
        <>
          <Widget.Charts.Item
            title={`Cost, ${DAYS} Days`}
            accessories={[{ text: `${formatCost(sum(costs))} est.` }]}
            color={Color.Orange}
            points={costs}
            min={0}
          />
          <Widget.Charts.Item
            title={`Tokens, ${DAYS} Days`}
            accessories={[{ text: formatTokens(sum(tokens)) }]}
            color={Color.Blue}
            points={tokens}
            min={0}
          />
        </>
      )}
    </Widget.Charts>
  );
}
