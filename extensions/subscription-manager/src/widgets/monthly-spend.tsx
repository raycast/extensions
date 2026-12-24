import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useRates } from "../rates";
import { useSubscriptions } from "../storage";
import { Subscription } from "../types";
import {
  formatCurrency,
  getBillingDayForMonth,
  getMonthSubscriptions,
  getMonthlyEquivalent,
  getSubscriptionsForDay,
} from "../utils";

const UPCOMING_DAYS = 7;

function openCommand(name: string) {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

function missingRatesTooltip(currencies: Set<string>): string | undefined {
  return currencies.size > 0 ? `Partial: missing exchange rates for ${[...currencies].sort().join(", ")}` : undefined;
}

export default function MonthlySpend() {
  const { primaryCurrency } = getPreferenceValues<Preferences>();
  const { subscriptions, isLoading: subscriptionsLoading } = useSubscriptions();
  // Widgets can't show toasts; a failed fetch shows up as stale, partial totals instead
  const { data: rates, isLoading: ratesLoading } = useRates(primaryCurrency, { onError: () => {} });

  const today = new Date();
  const month = today.getMonth();
  const year = today.getFullYear();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const active = subscriptions.filter((sub) => sub.status === "active");

  // Each stat tracks the currencies it had to leave out
  function toPrimary(amount: number, sub: Subscription, missing: Set<string>): number {
    if (sub.currency === primaryCurrency) return amount;
    const rate = rates?.[sub.currency];
    if (rate) return amount / rate;
    missing.add(sub.currency);
    return 0;
  }

  // This month: same total as the calendar and menu bar, split into paid and still due
  const monthMissing = new Set<string>();
  let monthTotal = 0;
  let monthPaid = 0;
  for (const sub of getMonthSubscriptions(month, year, subscriptions)) {
    const amount = toPrimary(getMonthlyEquivalent(sub.amount, sub.billingCycle), sub, monthMissing);
    monthTotal += amount;
    if (sub.billingCycle === "weekly") monthPaid += amount * (today.getDate() / daysInMonth);
    else if (getBillingDayForMonth(sub, month, year) <= today.getDate()) monthPaid += amount;
  }

  // Next 7 days: actual charges, counting a weekly bill once per occurrence
  const upcomingMissing = new Set<string>();
  let upcomingTotal = 0;
  let upcomingCount = 0;
  for (let i = 0; i < UPCOMING_DAYS; i++) {
    const day = new Date(year, month, today.getDate() + i);
    for (const sub of getSubscriptionsForDay(day.getDate(), day.getMonth(), day.getFullYear(), active)) {
      upcomingTotal += toPrimary(sub.amount, sub, upcomingMissing);
      upcomingCount++;
    }
  }

  const yearlyMissing = new Set<string>();
  const yearlyForecast =
    active.reduce(
      (sum, sub) => sum + toPrimary(getMonthlyEquivalent(sub.amount, sub.billingCycle), sub, yearlyMissing),
      0,
    ) * 12;

  const pausedCount = subscriptions.filter((sub) => sub.status === "paused").length;
  const paidFraction = monthTotal > 0 ? monthPaid / monthTotal : undefined;
  const monthName = today.toLocaleString("default", { month: "long" });
  // Name the ring in the title so an empty ring early in the month reads as "0% paid", not as broken
  const monthTitle = paidFraction === undefined ? monthName : `${monthName} · ${Math.round(paidFraction * 100)}% paid`;
  const monthTooltip = [
    `${formatCurrency(monthPaid, primaryCurrency)} paid, ${formatCurrency(monthTotal - monthPaid, primaryCurrency)} still due`,
    missingRatesTooltip(monthMissing),
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <Widget.Stats
      isLoading={subscriptionsLoading || ratesLoading}
      actions={
        <ActionPanel>
          <Action title="Open Analytics" icon={Icon.BarChart} onAction={() => openCommand("analytics")} />
          <Action title="Open Calendar" icon={Icon.Calendar} onAction={() => openCommand("manage-subscription")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No active subscriptions" subtitle="Add one to track your spending" />
      {active.length > 0 && (
        <>
          <Widget.Stats.Item
            id="this-month"
            title={monthTitle}
            value={formatCurrency(monthTotal, primaryCurrency)}
            fraction={paidFraction}
            color={Color.Green}
            isStale={monthMissing.size > 0}
            tooltip={monthTooltip}
            actions={
              <ActionPanel>
                <Action
                  title="Open Calendar"
                  icon={Icon.Calendar}
                  onAction={() => openCommand("manage-subscription")}
                />
              </ActionPanel>
            }
          />
          <Widget.Stats.Item
            id="next-7-days"
            title="Next 7 Days"
            value={formatCurrency(upcomingTotal, primaryCurrency)}
            isStale={upcomingMissing.size > 0}
            tooltip={[
              `${upcomingCount} ${upcomingCount === 1 ? "bill" : "bills"} due`,
              missingRatesTooltip(upcomingMissing),
            ]
              .filter(Boolean)
              .join("\n")}
            actions={
              <ActionPanel>
                <Action
                  title="Open Calendar"
                  icon={Icon.Calendar}
                  onAction={() => openCommand("manage-subscription")}
                />
              </ActionPanel>
            }
          />
          <Widget.Stats.Item
            id="yearly-forecast"
            title="Yearly Forecast"
            value={formatCurrency(yearlyForecast, primaryCurrency)}
            isStale={yearlyMissing.size > 0}
            tooltip={missingRatesTooltip(yearlyMissing)}
            actions={
              <ActionPanel>
                <Action title="Open Analytics" icon={Icon.BarChart} onAction={() => openCommand("analytics")} />
              </ActionPanel>
            }
          />
          <Widget.Stats.Item
            id="active-count"
            title="Active"
            value={String(active.length)}
            tooltip={pausedCount > 0 ? `${pausedCount} paused` : undefined}
            actions={
              <ActionPanel>
                <Action
                  title="Open All Subscriptions"
                  icon={Icon.List}
                  onAction={() => openCommand("subscription-list")}
                />
              </ActionPanel>
            }
          />
        </>
      )}
    </Widget.Stats>
  );
}
