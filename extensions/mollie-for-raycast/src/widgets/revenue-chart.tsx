import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { formatAmount } from "../format";
import { listPaidSince, revenue, signIn, startOfDay, summary, useWidget, launch } from "../mollie";

export default function RevenueChart() {
  const { data, isLoading, error, revalidate } = useWidget("revenue-chart", () => listPaidSince(startOfDay(30), 20));
  const payments = data?.signedIn ? data.data : undefined;

  const charts =
    payments &&
    (() => {
      const { today, yesterdaySoFar, currency } = summary(payments);
      // Today as a running total at each payment, against yesterday's total at this time.
      let running = 0;
      const todayPoints = payments
        .filter((p) => p.paidAt && new Date(p.paidAt) >= startOfDay(0) && p.amount.currency === currency)
        .sort((a, b) => a.paidAt!.localeCompare(b.paidAt!))
        .map((p) => ({ time: new Date(p.paidAt!), value: (running += Number(p.amount.value)) }))
        // A chart holds 120 points: on busy days keep every nth running total, always the latest.
        .filter((_, i, all) => (all.length - 1 - i) % Math.ceil(all.length / 100) === 0);
      const days = Array.from({ length: 30 }, (_, i) => {
        const back = 29 - i;
        return revenue(payments, startOfDay(back), back === 0 ? undefined : startOfDay(back - 1)).totals[currency] ?? 0;
      });
      const month = days.reduce((sum, day) => sum + day, 0);
      return {
        currency,
        today: today.totals[currency] ?? 0,
        before: yesterdaySoFar.totals[currency] ?? 0,
        todayPoints,
        days,
        month,
      };
    })();

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error && !data && <Action title="Try Again" icon={Icon.RotateClockwise} onAction={revalidate} />}
          {data?.signedIn === false ? (
            <Action
              title="Sign in to Mollie"
              icon={Icon.Person}
              onAction={() => signIn().then(revalidate, (e) => showFailureToast(e, { title: "Couldn't sign in" }))}
            />
          ) : (
            <Action title="Open Revenue" icon={Icon.BarChart} onAction={launch("revenue")} />
          )}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          data?.signedIn === false ? "Sign in to Mollie" : error && !data ? "Couldn't reach Mollie" : "No revenue yet"
        }
      />
      {charts && (
        <>
          <Widget.Charts.Item
            title="Today"
            accessories={[{ text: formatAmount(charts.today, charts.currency) }]}
            color={Color.Blue}
            points={[
              { time: startOfDay(0), value: 0 },
              ...charts.todayPoints,
              { time: Date.now(), value: charts.today },
            ]}
            start={startOfDay(0)}
            end={Math.max(Date.now(), startOfDay(0).getTime() + 1)}
            min={0}
            referenceLine={charts.before || undefined}
          />
          <Widget.Charts.Item
            title="Last 30 days"
            accessories={[{ text: formatAmount(charts.month, charts.currency) }]}
            points={charts.days}
            min={0}
          />
        </>
      )}
    </Widget.Charts>
  );
}
