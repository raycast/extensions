import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { formatAmount } from "../format";
import { Balance, listPaidSince, mollie, signIn, startOfDay, summary, useWidget, launch } from "../mollie";

export default function RevenueToday() {
  const { data, isLoading, error, revalidate } = useWidget("revenue-today", async () => {
    const [payments, balance] = await Promise.all([
      listPaidSince(startOfDay(7)),
      mollie<Balance>("/balances/primary").catch(() => undefined),
    ]);
    return { ...summary(payments, balance?.currency), balance };
  });
  const stats = data?.signedIn ? data.data : undefined;
  const amount = (totals: Record<string, number>) => formatAmount(totals[stats!.currency] ?? 0, stats!.currency);

  return (
    <Widget.Stats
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
      {stats && (
        <>
          <Widget.Stats.Item
            title={
              stats.change === undefined ? "Today" : `Today, ${stats.change >= 0 ? "+" : "−"}${Math.abs(stats.change)}%`
            }
            value={amount(stats.today.totals)}
            tooltip="Compared to yesterday at this time"
          />
          <Widget.Stats.Item title="Payments today" value={String(stats.today.count)} />
          <Widget.Stats.Item title="Last 7 days" value={amount(stats.week.totals)} />
          {stats.balance && <Widget.Stats.Item title="Available" value={formatAmount(stats.balance.availableAmount)} />}
        </>
      )}
    </Widget.Stats>
  );
}
