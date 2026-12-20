import { Action, ActionPanel, environment, Icon, List, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { paymentRows, saveCsv } from "./export";
import { formatAmount, formatDate, methodIcon, methodName } from "./format";
import { isTestMode, largest, listPaidSince, Payment, revenue, Revenue, startOfDay, withMollie } from "./mollie";
import { LoadError } from "./load-error";
import { PaymentsList } from "./payments-list";

type Range = "days" | "weeks" | "months";

const RANGES: Record<Range, { title: string; count: number }> = {
  days: { title: "Last 30 Days", count: 30 },
  weeks: { title: "Last 12 Weeks", count: 12 },
  months: { title: "Last 12 Months", count: 12 },
};

interface Period {
  start: Date;
  end: Date;
  label: string;
  payments: Payment[];
  revenue: Revenue;
}

/** Start of the period `back` steps before the current one. */
function periodStart(range: Range, back: number) {
  const date = startOfDay(0);
  if (range === "days") date.setDate(date.getDate() - back);
  if (range === "weeks") date.setDate(date.getDate() - ((date.getDay() + 6) % 7) - back * 7); // weeks start on Monday
  if (range === "months") date.setMonth(date.getMonth() - back, 1);
  return date;
}

function label(range: Range, start: Date) {
  if (range === "months") return start.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const day = formatDate(start.toISOString());
  if (range === "weeks") return `Week of ${day}`;
  return start.toDateString() === new Date().toDateString() ? "Today" : day;
}

function periods(range: Range, payments: Payment[]): Period[] {
  return Array.from({ length: RANGES[range].count }, (_, back) => {
    const start = periodStart(range, back);
    const end = back === 0 ? new Date(8.64e15) : periodStart(range, back - 1);
    const inPeriod = payments.filter((p) => p.paidAt && new Date(p.paidAt) >= start && new Date(p.paidAt) < end);
    return { start, end, label: label(range, start), payments: inPeriod, revenue: revenue(inPeriod, start, end) };
  });
}

/** Bar chart of every period, oldest left, with the selected one highlighted. */
function chart(all: Period[], selected: Period, currency: string) {
  const values = [...all].reverse().map((p) => p.revenue.totals[currency] ?? 0);
  const max = Math.max(...values, 1);
  const [width, height, gap] = [640, 180, 6];
  const bar = (width - gap * (values.length - 1)) / values.length;
  const dark = environment.appearance === "dark";
  const bars = values
    .map((value, i) => {
      const h = Math.max((value / max) * (height - 24), value > 0 ? 3 : 1);
      const isSelected = all.length - 1 - i === all.indexOf(selected);
      const fill = isSelected ? "#3D8BFF" : dark ? "#FFFFFF" : "#000000";
      const opacity = isSelected ? 1 : 0.16;
      return `<rect x="${i * (bar + gap)}" y="${height - h}" width="${bar}" height="${h}" rx="3" fill="${fill}" fill-opacity="${opacity}"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${bars}</svg>`;
  return `![Revenue chart](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

function PeriodDetail({ period, all, currency }: { period: Period; all: Period[]; currency: string }) {
  const { Label, Separator } = List.Item.Detail.Metadata;
  // Everything in one currency: the one with the most revenue in the whole range.
  const { totals, counts, byMethod } = period.revenue;
  const total = totals[currency] ?? 0;
  const count = counts[currency] ?? 0;
  const refunded = period.payments
    .filter((p) => p.amountRefunded?.currency === currency)
    .reduce((sum, p) => sum + Number(p.amountRefunded!.value), 0);
  const methods = Object.entries(byMethod)
    .filter(([, m]) => (m.totals[currency] ?? 0) > 0)
    .sort(([, a], [, b]) => (b.totals[currency] ?? 0) - (a.totals[currency] ?? 0));

  return (
    <List.Item.Detail
      markdown={chart(all, period, currency)}
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Revenue" text={formatAmount(total, currency)} />
          <Label title="Payments" text={String(count)} />
          {count > 0 && <Label title="Average" text={formatAmount(total / count, currency)} />}
          {refunded > 0 && <Label title="Refunded" text={formatAmount(-refunded, currency)} />}
          {methods.length > 0 && <Separator />}
          {methods.map(([method, m]) => (
            <Label
              key={method}
              title={methodName(method)}
              icon={methodIcon(method)}
              text={formatAmount(m.totals[currency] ?? 0, currency)}
            />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function Command() {
  const [range, setRange] = useState<Range>("days");
  const since = periodStart(range, RANGES[range].count - 1);
  const {
    data: { payments, partial } = { payments: [], partial: false },
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    (since: number, testMode: boolean) => {
      void testMode; // part of the cache key, so test and live data stay apart
      return listPaidSince(new Date(since), 40).then((paid) => ({ payments: [...paid], partial: paid.partial }));
    },
    [since.getTime(), isTestMode()],
    { keepPreviousData: true },
  );
  const all = periods(range, payments);
  const sums: Record<string, number> = {};
  for (const [c, total] of all.flatMap((p) => Object.entries(p.revenue.totals))) sums[c] = (sums[c] ?? 0) + total;
  const currency = largest(sums) ?? "EUR";

  async function exportPayments(period?: Period) {
    try {
      const rows = (period ? period.payments : all.flatMap((p) => p.payments)).filter((p) => p.status === "paid");
      const name = period ? `mollie-payments-${period.label}` : `mollie-payments-${RANGES[range].title}`;
      await saveCsv([{ name: name.toLowerCase(), rows: paymentRows(rows) }]);
    } catch (error) {
      showFailureToast(error, { title: "Couldn't export payments" });
    }
  }

  if (error && !payments.length) {
    return (
      <List>
        <LoadError error={error} onRetry={revalidate} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={payments.length > 0 || !isLoading}
      searchBarPlaceholder="Search periods"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={range} onChange={(value) => setRange(value as Range)}>
          {Object.entries(RANGES).map(([value, { title }]) => (
            <List.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      <List.Section title={partial ? "Only the latest 10,000 payments in this range" : undefined}>
        {all.map((period) => (
          <List.Item
            key={period.start.toISOString()}
            title={period.label}
            accessories={[{ text: formatAmount(period.revenue.totals[currency] ?? 0, currency) }]}
            detail={<PeriodDetail period={period} all={all} currency={currency} />}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Payments"
                  icon={Icon.List}
                  target={<PaymentsList items={period.payments} title={period.label} />}
                />
                <Action
                  title="Export Payments as Csv"
                  icon={Icon.Download}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={() => exportPayments(period)}
                />
                <Action
                  title="Export All Payments"
                  icon={Icon.Download}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                  onAction={() => exportPayments()}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

export default withMollie(Command);
