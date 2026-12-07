import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { DisconnectAction, RequireConnection } from "./components/connect";
import { ErrorView } from "./components/error-view";
import { getOrdersBetween, sumRevenue, type Order } from "./lib/api";
import { formatMoney, formatRevenue } from "./lib/format";
import { LOCALE } from "./lib/locale";

export default function Command() {
  return (
    <RequireConnection>
      <SalesReport />
    </RequireConnection>
  );
}

/** Enough for a busy month; past it the report says the numbers are partial. */
const MAX_PAGES = 25;
const TOP_PRODUCTS = 10;

interface Period {
  key: string;
  title: string;
  /** What the change is measured against. */
  against: string;
  current: Order[];
  previous: Order[];
}

interface Report {
  periods: Period[];
  topProducts: { name: string; quantity: number; revenue: number; currency: string }[];
  truncated: boolean;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Monday, as in the ikas admin. */
function startOfWeek(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - day);
}

/**
 * Each period so far against the same stretch of the one before it: today until now against
 * yesterday until the same hour, and so on. Comparing a half day with a whole one would always
 * look like a drop.
 */
async function loadReport(): Promise<Report> {
  const now = new Date();
  const today = startOfDay(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const week = startOfWeek(now);
  const lastWeek = new Date(week.getFullYear(), week.getMonth(), week.getDate() - 7);
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const from = Math.min(lastWeek.getTime(), lastMonth.getTime());
  const { orders, truncated } = await getOrdersBetween(from, now.getTime() + 60_000, MAX_PAGES);
  const between = (start: number, end: number) =>
    orders.filter((order) => order.orderedAt != null && order.orderedAt >= start && order.orderedAt < end);

  const elapsed = (start: Date) => now.getTime() - start.getTime();
  // Last month may be shorter than the days gone by this month; stop at its end.
  const lastMonthEnd = Math.min(lastMonth.getTime() + elapsed(month), month.getTime());

  const periods: Period[] = [
    {
      key: "today",
      title: "Today",
      against: "vs. yesterday at the same hour",
      current: between(today.getTime(), now.getTime() + 60_000),
      previous: between(yesterday.getTime(), yesterday.getTime() + elapsed(today)),
    },
    {
      key: "week",
      title: "This Week",
      against: "vs. the same stretch of last week",
      current: between(week.getTime(), now.getTime() + 60_000),
      previous: between(lastWeek.getTime(), lastWeek.getTime() + elapsed(week)),
    },
    {
      key: "month",
      title: "This Month",
      against: "vs. the same stretch of last month",
      current: between(month.getTime(), now.getTime() + 60_000),
      previous: between(lastMonth.getTime(), lastMonthEnd),
    },
  ];

  const products = new Map<string, { name: string; quantity: number; revenue: number; currency: string }>();
  for (const order of periods[2].current) {
    for (const line of order.orderLineItems) {
      if (line.deleted) continue;
      const values = (line.variant.variantValues ?? []).map((v) => v.variantValueName).filter(Boolean);
      const name = line.variant.name + (values.length ? ` (${values.join(" / ")})` : "");
      // One row per product and currency, so lira and euro sales are never added together.
      const key = `${name}\u0000${order.currencyCode}`;
      const entry = products.get(key) ?? { name, quantity: 0, revenue: 0, currency: order.currencyCode };
      entry.quantity += line.quantity;
      entry.revenue += line.finalPrice ?? 0;
      products.set(key, entry);
    }
  }
  const topProducts = [...products.values()].sort((a, b) => b.quantity - a.quantity).slice(0, TOP_PRODUCTS);

  return { periods, topProducts, truncated };
}

/** The currency with the most revenue, so a change is measured in one currency. */
function mainCurrency(revenue: Record<string, number>): string {
  return Object.entries(revenue).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "TRY";
}

function change(current: number, previous: number): List.Item.Accessory | undefined {
  if (previous === 0) return current > 0 ? { tag: { value: "new", color: Color.Green } } : undefined;
  const percent = ((current - previous) / previous) * 100;
  const text = `${percent >= 0 ? "+" : ""}${percent.toLocaleString(LOCALE, { maximumFractionDigits: 0 })}%`;
  return { tag: { value: text, color: percent >= 0 ? Color.Green : Color.Red } };
}

function SalesReport() {
  const { data: report, isLoading, error, revalidate } = useCachedPromise(loadReport, []);

  if (error) {
    return (
      <List>
        <ErrorView error={error} onReconnected={revalidate} />
      </List>
    );
  }

  const actions = (
    <ActionPanel>
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <ActionPanel.Section>
        <DisconnectAction />
      </ActionPanel.Section>
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search periods or products">
      {report && (
        <List.Section
          title="Revenue"
          subtitle={
            report.truncated ? "Too many orders, the numbers may be incomplete" : "excluding cancellations and refunds"
          }
        >
          {report.periods.map((period) => {
            const revenue = sumRevenue(period.current);
            const previous = sumRevenue(period.previous);
            const currency = mainCurrency(revenue);
            const count = period.current.length;
            // Averaged over the orders in the main currency only, so dollars are not spread over lira orders.
            const inCurrency = period.current.filter((order) => order.currencyCode === currency).length;
            const average = inCurrency ? (revenue[currency] ?? 0) / inCurrency : 0;
            const delta = change(revenue[currency] ?? 0, previous[currency] ?? 0);
            return (
              <List.Item
                key={period.key}
                title={period.title}
                subtitle={formatRevenue(revenue)}
                icon={Icon.BarChart}
                accessories={[
                  {
                    text: `${count} ${count === 1 ? "order" : "orders"}`,
                    tooltip: `Previous period: ${period.previous.length} ${period.previous.length === 1 ? "order" : "orders"}`,
                  },
                  {
                    text: inCurrency ? `avg. ${formatMoney(average, currency)}` : undefined,
                    tooltip: "Average order value",
                  },
                  ...(delta ? [{ ...delta, tooltip: `Revenue, ${period.against}` }] : []),
                ]}
                actions={actions}
              />
            );
          })}
        </List.Section>
      )}
      {report && report.topProducts.length > 0 && (
        <List.Section title="Top Sellers This Month">
          {report.topProducts.map((product, index) => (
            <List.Item
              key={`${product.name}-${product.currency}`}
              title={product.name}
              icon={{ source: Icon.Trophy, tintColor: index < 3 ? Color.Yellow : Color.SecondaryText }}
              accessories={[
                { text: `${product.quantity} sold` },
                { text: formatMoney(product.revenue, product.currency) },
              ]}
              actions={actions}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
