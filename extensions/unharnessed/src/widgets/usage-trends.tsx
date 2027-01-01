import { Color, Icon, Widget } from "@raycast/api";
import { CardActions } from "@/lib/components/CardActions";
import { formatCost, formatTokens, oneLine } from "@/lib/format";
import { HISTORY_DAYS } from "@/lib/usage";
import { useUsageHistory } from "@/lib/widgets/data";

const HOUR_MS = 60 * 60 * 1000;

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export default function UsageTrends() {
  const { data, isLoading, error, revalidate } = useUsageHistory();
  const now = Date.now();
  const days = data?.days ?? [];
  const hours = data?.hours ?? [];
  // Averages leave out idle days, so a week off doesn't hide what a working day costs.
  const activeDays = days.filter((day) => day.turns > 0);
  const averageCost = average(activeDays.map((day) => day.cost));
  const averageTokens = average(activeDays.map((day) => day.tokens));
  const today = data?.today;
  const period = `${HISTORY_DAYS} days`;
  // A first scan of a long history stops at its time budget: its charts are partial until it completes.
  const reading: Widget.Accessory[] =
    data && !data.complete
      ? [{ icon: Icon.Clock, tooltip: "Still reading older sessions: these totals may grow" }]
      : [];

  return (
    <Widget.Charts isLoading={isLoading} actions={<CardActions onRefresh={revalidate} />}>
      {error ? (
        <Widget.EmptyState title="Couldn't read the sessions" subtitle={oneLine(error.message, 80)} />
      ) : (
        <Widget.EmptyState title="No usage yet" subtitle={`Nothing answered in the last ${period}`} />
      )}
      {data?.hasUsage && (
        <Widget.Charts.Item
          title="Cost per Day"
          points={days.map((day) => day.cost)}
          min={0}
          referenceLine={averageCost || undefined}
          color={Color.Green}
          accessories={[
            ...reading,
            { text: formatCost(today?.cost), tooltip: "Today" },
            {
              text: `avg ${formatCost(averageCost)}`,
              tooltip: `Dashed line: average cost of an active day, last ${period}`,
            },
          ]}
        />
      )}
      {data?.hasUsage && (
        <Widget.Charts.Item
          title="Tokens per Hour"
          // Each hour's reading sits in the middle of its hour; the current hour's, at the present.
          points={hours.map((hour) => ({ time: Math.min(hour.start + HOUR_MS / 2, now), value: hour.tokens }))}
          start={hours[0]?.start ?? now - 24 * HOUR_MS}
          end={now}
          min={0}
          color={Color.Purple}
          accessories={[
            ...reading,
            {
              text: formatTokens(sum(hours.map((hour) => hour.tokens))),
              tooltip: "Input and output tokens, last 24 hours",
            },
          ]}
        />
      )}
      {data?.hasUsage && (
        <Widget.Charts.Item
          title="Tokens per Day"
          points={days.map((day) => day.tokens)}
          min={0}
          referenceLine={averageTokens || undefined}
          color={Color.Blue}
          accessories={[
            ...reading,
            {
              text: formatTokens(sum(days.map((day) => day.tokens))),
              tooltip: `Input and output tokens, last ${period}`,
            },
          ]}
        />
      )}
      {data?.hasUsage && (
        <Widget.Charts.Item
          title="Sessions per Day"
          points={days.map((day) => day.sessions)}
          min={0}
          color={Color.Orange}
          accessories={[...reading, { text: String(today?.sessions ?? 0), tooltip: "Sessions that worked today" }]}
        />
      )}
    </Widget.Charts>
  );
}
