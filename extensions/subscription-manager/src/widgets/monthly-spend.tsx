import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useRates } from "../rates";
import { useSubscriptions } from "../storage";
import { Subscription } from "../types";
import { formatCurrency, getMonthSubscriptions, getMonthlyEquivalent, getSubscriptionsForDay } from "../utils";

const UPCOMING_DAYS = 7;

// What a stat had to convert, so it can say when its number is partial or uses old rates
interface Conversion {
  missing: Set<string>;
  converted: boolean;
}

function newConversion(): Conversion {
  return { missing: new Set(), converted: false };
}

function openCommand(name: string) {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

export default function MonthlySpend() {
  const { primaryCurrency } = getPreferenceValues<Preferences>();
  const { subscriptions, isLoading: subscriptionsLoading } = useSubscriptions();
  // Widgets can't show toasts; failures show up as stale stats instead
  const { data: rates, isLoading: ratesLoading, error: ratesError } = useRates(primaryCurrency, { onError: () => {} });

  const today = new Date();
  const month = today.getMonth();
  const year = today.getFullYear();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const active = subscriptions.filter((sub) => sub.status === "active");

  function toPrimary(amount: number, sub: Subscription, conversion: Conversion): number {
    if (sub.currency === primaryCurrency) return amount;
    const rate = rates?.[sub.currency];
    if (!rate) {
      conversion.missing.add(sub.currency);
      return 0;
    }
    conversion.converted = true;
    return amount / rate;
  }

  // A failed refresh keeps the last saved rates, so converted values are only as fresh as those
  function staleness(conversion: Conversion): { isStale: boolean; notes: string[] } {
    const notes: string[] = [];
    if (conversion.missing.size > 0) {
      notes.push(`Partial: missing exchange rates for ${[...conversion.missing].sort().join(", ")}`);
    }
    if (ratesError && conversion.converted) notes.push("Exchange rates couldn't refresh; using the last saved rates");
    return { isStale: notes.length > 0, notes };
  }

  // This month: same total as the calendar and menu bar
  const monthConversion = newConversion();
  const monthTotal = getMonthSubscriptions(month, year, subscriptions).reduce(
    (sum, sub) => sum + toPrimary(getMonthlyEquivalent(sub.amount, sub.billingCycle), sub, monthConversion),
    0,
  );

  // The ring follows actual charges, so it respects start dates and counts annual bills in full
  let billedThisMonth = 0;
  let billedSoFar = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    for (const sub of getSubscriptionsForDay(day, month, year, active)) {
      const amount = toPrimary(sub.amount, sub, monthConversion);
      billedThisMonth += amount;
      if (day <= today.getDate()) billedSoFar += amount;
    }
  }

  // Next 7 days: actual charges, counting a weekly bill once per occurrence
  const upcomingConversion = newConversion();
  let upcomingTotal = 0;
  let upcomingCount = 0;
  for (let i = 0; i < UPCOMING_DAYS; i++) {
    const day = new Date(year, month, today.getDate() + i);
    for (const sub of getSubscriptionsForDay(day.getDate(), day.getMonth(), day.getFullYear(), active)) {
      upcomingTotal += toPrimary(sub.amount, sub, upcomingConversion);
      upcomingCount++;
    }
  }

  const yearlyConversion = newConversion();
  const yearlyForecast =
    active.reduce(
      (sum, sub) => sum + toPrimary(getMonthlyEquivalent(sub.amount, sub.billingCycle), sub, yearlyConversion),
      0,
    ) * 12;

  const pausedCount = subscriptions.filter((sub) => sub.status === "paused").length;
  const paidFraction = billedThisMonth > 0 ? billedSoFar / billedThisMonth : undefined;
  const monthName = today.toLocaleString("default", { month: "long" });
  // Name the ring in the title so an empty ring early in the month reads as "0% paid", not as broken
  const monthTitle = paidFraction === undefined ? monthName : `${monthName} · ${Math.round(paidFraction * 100)}% paid`;

  const monthStale = staleness(monthConversion);
  const upcomingStale = staleness(upcomingConversion);
  const yearlyStale = staleness(yearlyConversion);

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
            isStale={monthStale.isStale}
            tooltip={[
              `${formatCurrency(billedSoFar, primaryCurrency)} of ${formatCurrency(billedThisMonth, primaryCurrency)} billed so far this month`,
              ...monthStale.notes,
            ].join("\n")}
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
            isStale={upcomingStale.isStale}
            tooltip={[`${upcomingCount} ${upcomingCount === 1 ? "bill" : "bills"} due`, ...upcomingStale.notes].join(
              "\n",
            )}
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
            isStale={yearlyStale.isStale}
            tooltip={yearlyStale.notes.length > 0 ? yearlyStale.notes.join("\n") : undefined}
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
