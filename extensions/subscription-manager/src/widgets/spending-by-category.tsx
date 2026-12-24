import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useRates } from "../rates";
import { useSubscriptions } from "../storage";
import { formatCurrency, getMonthlyEquivalent } from "../utils";

// Rings are colored by rank, so the biggest category always gets the first color
const RING_COLORS = [Color.Blue, Color.Purple, Color.Orange, Color.Green, Color.Magenta, Color.Yellow, Color.Red];

interface CategoryTotal {
  category: string;
  total: number;
  count: number;
  missingCurrencies: Set<string>;
}

function openAnalytics() {
  return launchCommand({ name: "analytics", type: LaunchType.UserInitiated });
}

export default function SpendingByCategory() {
  const { primaryCurrency } = getPreferenceValues<Preferences>();
  const { subscriptions, isLoading: subscriptionsLoading } = useSubscriptions();
  // Widgets can't show toasts; a failed fetch shows up as stale rings instead
  const { data: rates, isLoading: ratesLoading } = useRates(primaryCurrency, { onError: () => {} });

  // Map instead of a plain object so custom category names like "constructor" are safe keys
  const categories = new Map<string, CategoryTotal>();
  for (const sub of subscriptions) {
    if (sub.status !== "active") continue;
    const entry = categories.get(sub.category) ?? {
      category: sub.category,
      total: 0,
      count: 0,
      missingCurrencies: new Set<string>(),
    };
    const monthly = getMonthlyEquivalent(sub.amount, sub.billingCycle);
    const rate = sub.currency === primaryCurrency ? 1 : rates?.[sub.currency];
    if (rate) entry.total += monthly / rate;
    else entry.missingCurrencies.add(sub.currency);
    entry.count++;
    categories.set(sub.category, entry);
  }

  const totals = [...categories.values()].sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));
  const grandTotal = totals.reduce((sum, entry) => sum + entry.total, 0);

  return (
    <Widget.Gauges
      isLoading={subscriptionsLoading || ratesLoading}
      actions={
        <ActionPanel>
          <Action title="Open Analytics" icon={Icon.BarChart} onAction={openAnalytics} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No active subscriptions" subtitle="Add one to see where your money goes" />
      {totals.map((entry, index) => {
        const share = grandTotal > 0 ? entry.total / grandTotal : undefined;
        const missing = [...entry.missingCurrencies].sort();
        return (
          <Widget.Gauges.Item
            key={entry.category}
            id={`category:${entry.category}`}
            title={entry.category}
            value={`${formatCurrency(entry.total, primaryCurrency)}/mo`}
            subtitle={[
              share !== undefined ? `${Math.round(share * 100)}% of monthly spend` : undefined,
              `${entry.count} ${entry.count === 1 ? "subscription" : "subscriptions"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            fraction={share}
            color={RING_COLORS[index % RING_COLORS.length]}
            isStale={missing.length > 0}
            tooltip={missing.length > 0 ? `Partial: missing exchange rates for ${missing.join(", ")}` : undefined}
            actions={
              <ActionPanel>
                <Action title="Open Analytics" icon={Icon.BarChart} onAction={openAnalytics} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
