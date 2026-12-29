import { Action, ActionPanel, Color, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useRates } from "../rates";
import { useSubscriptions } from "../storage";
import { formatCurrency, getMonthlyEquivalent } from "../utils";

// Rings are colored by rank, so the biggest category always gets the first color
const RING_COLORS = [Color.Blue, Color.Purple, Color.Orange, Color.Green, Color.Magenta, Color.Yellow, Color.Red];
// Raycast shows at most 12 items on a card, so the smallest categories fold into one "Other" ring
const MAX_GAUGES = 12;

interface CategoryTotal {
  id: string;
  title: string;
  total: number;
  count: number;
  missingCurrencies: Set<string>;
  converted: boolean;
}

function openAnalytics() {
  return launchCommand({ name: "analytics", type: LaunchType.UserInitiated });
}

function mergeCategories(entries: CategoryTotal[]): CategoryTotal {
  return {
    id: "other-categories",
    title: `Other (${entries.length} categories)`,
    total: entries.reduce((sum, entry) => sum + entry.total, 0),
    count: entries.reduce((sum, entry) => sum + entry.count, 0),
    missingCurrencies: new Set(entries.flatMap((entry) => [...entry.missingCurrencies])),
    converted: entries.some((entry) => entry.converted),
  };
}

export default function SpendingByCategory() {
  const { primaryCurrency } = getPreferenceValues<Preferences>();
  const { subscriptions, isLoading: subscriptionsLoading } = useSubscriptions();
  // Widgets can't show toasts; failures show up as stale rings instead
  const { data: rates, isLoading: ratesLoading, error: ratesError } = useRates(primaryCurrency, { onError: () => {} });

  // Map instead of a plain object so custom category names like "constructor" are safe keys
  const categories = new Map<string, CategoryTotal>();
  for (const sub of subscriptions) {
    if (sub.status !== "active") continue;
    const entry = categories.get(sub.category) ?? {
      id: `category:${sub.category}`,
      title: sub.category,
      total: 0,
      count: 0,
      missingCurrencies: new Set<string>(),
      converted: false,
    };
    const monthly = getMonthlyEquivalent(sub.amount, sub.billingCycle);
    if (sub.currency === primaryCurrency) {
      entry.total += monthly;
    } else if (rates?.[sub.currency]) {
      entry.total += monthly / rates[sub.currency];
      entry.converted = true;
    } else {
      entry.missingCurrencies.add(sub.currency);
    }
    entry.count++;
    categories.set(sub.category, entry);
  }

  const sorted = [...categories.values()].sort((a, b) => b.total - a.total || a.title.localeCompare(b.title));
  const totals =
    sorted.length > MAX_GAUGES
      ? [...sorted.slice(0, MAX_GAUGES - 1), mergeCategories(sorted.slice(MAX_GAUGES - 1))]
      : sorted;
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
        const notes: string[] = [];
        if (entry.missingCurrencies.size > 0) {
          notes.push(`Partial: missing exchange rates for ${[...entry.missingCurrencies].sort().join(", ")}`);
        }
        // A failed refresh keeps the last saved rates, so converted totals are only as fresh as those
        if (ratesError && entry.converted) notes.push("Exchange rates couldn't refresh; using the last saved rates");
        return (
          <Widget.Gauges.Item
            key={entry.id}
            id={entry.id}
            title={entry.title}
            value={`${formatCurrency(entry.total, primaryCurrency)}/mo`}
            subtitle={[
              share !== undefined ? `${Math.round(share * 100)}% of monthly spend` : undefined,
              `${entry.count} ${entry.count === 1 ? "subscription" : "subscriptions"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            fraction={share}
            color={RING_COLORS[index % RING_COLORS.length]}
            isStale={notes.length > 0}
            tooltip={notes.length > 0 ? notes.join("\n") : undefined}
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
