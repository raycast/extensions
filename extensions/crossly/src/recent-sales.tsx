import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { type Sale, webUrl } from "./lib/api";
import { ErrorEmptyView, reportError } from "./lib/errors";
import { formatDateTime, formatMoney, saleNet, type SaleTotals, toNumber, totalsByCurrency } from "./lib/format";
import { usePlatformNames } from "./lib/hooks";
import { loadSales, type SalesRange } from "./lib/sales";

const RANGES: { value: SalesRange; title: string }[] = [
  { value: "today", title: "Today" },
  { value: "7d", title: "Last 7 Days" },
  { value: "30d", title: "Last 30 Days" },
];

function totalsLine(t: SaleTotals): string {
  return `${t.count} sale${t.count === 1 ? "" : "s"} · Revenue ${formatMoney(t.revenue, t.currency)} · Fees ${formatMoney(
    t.fees,
    t.currency,
  )} · Net ${formatMoney(t.net, t.currency)}`;
}

export default function RecentSales() {
  const [range, setRange] = useState<SalesRange>("today");
  const platformName = usePlatformNames();
  // No keepPreviousData: after a period switch the rows and totals must never be another period's.
  const { data, isLoading, error, revalidate } = useCachedPromise(loadSales, [range], {
    onError: (e) => reportError(e, "Couldn't load sales"),
  });
  const sales = data?.sales ?? [];
  const titles = data?.titles ?? {};
  const totals = totalsByCurrency(sales);
  const rangeTitle = RANGES.find((r) => r.value === range)?.title ?? "";

  // Section title carries the totals: one section per currency so amounts are never summed across currencies.
  const sections = totals.length
    ? totals.map((t) => ({
        key: t.currency,
        title: totals.length > 1 ? `${rangeTitle} (${t.currency})` : rangeTitle,
        subtitle: totalsLine(t),
        rows: sales.filter((s) => (s.currency || "USD") === t.currency),
      }))
    : [{ key: "all", title: rangeTitle, subtitle: undefined, rows: sales }];
  const cancelled = sales.filter((s) => s.cancelledAt);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter sales by title or marketplace"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" storeValue onChange={(v) => setRange(v as SalesRange)}>
          {RANGES.map((r) => (
            <List.Dropdown.Item key={r.value} value={r.value} title={r.title} />
          ))}
        </List.Dropdown>
      }
    >
      {error && sales.length === 0 ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : isLoading ? null : (
        <List.EmptyView
          icon={Icon.BankNote}
          title={`No Sales ${range === "today" ? "Today" : `in the ${rangeTitle}`}`}
          description="New sales from every connected marketplace show up here."
        />
      )}
      {sections.map((section) => (
        <List.Section key={section.key} title={section.title} subtitle={section.subtitle}>
          {section.rows
            .filter((s) => !s.cancelledAt)
            .map((sale) => (
              <SaleItem
                key={sale.id}
                sale={sale}
                title={(sale.listingId && titles[sale.listingId]) || "Untitled item"}
                platformName={platformName}
                onRefresh={revalidate}
              />
            ))}
        </List.Section>
      ))}
      {cancelled.length > 0 ? (
        <List.Section title="Cancelled or Refunded" subtitle="Not counted in the totals">
          {cancelled.map((sale) => (
            <SaleItem
              key={sale.id}
              sale={sale}
              title={(sale.listingId && titles[sale.listingId]) || "Untitled item"}
              platformName={platformName}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function SaleItem({
  sale,
  title,
  platformName,
  onRefresh,
}: {
  sale: Sale;
  title: string;
  platformName: (id: string) => string;
  onRefresh: () => void;
}) {
  const currency = sale.currency || "USD";
  const price = toNumber(sale.salePrice);
  const fee = toNumber(sale.platformFee);
  const net = saleNet(sale);
  const url = sale.orderId ? `${webUrl()}/orders/${sale.orderId}` : `${webUrl()}/sales/${sale.id}`;
  const marketplace = platformName(sale.platform);

  return (
    <List.Item
      title={title}
      subtitle={marketplace}
      keywords={[marketplace, sale.platform, sale.platformOrderId ?? ""].filter(Boolean)}
      icon={sale.cancelledAt ? { source: Icon.XMarkCircle, tintColor: Color.SecondaryText } : Icon.BankNote}
      accessories={[
        {
          tag: {
            value: `${net >= 0 ? "+" : ""}${formatMoney(net, currency)}`,
            color: sale.cancelledAt ? Color.SecondaryText : net >= 0 ? Color.Green : Color.Red,
          },
          tooltip: `Sale ${formatMoney(price, currency)} · Fees ${formatMoney(fee, currency)} · Net ${formatMoney(net, currency)}`,
        },
        { text: formatMoney(price, currency), tooltip: "Sale price" },
        { text: formatDateTime(sale.detectedAt), tooltip: "Sold" },
      ]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Crossly" url={url} />
          {sale.listingId ? (
            <Action.OpenInBrowser title="Open Listing" url={`${webUrl()}/listings/${sale.listingId}/edit`} />
          ) : null}
          {sale.platformOrderId ? (
            <Action.CopyToClipboard title="Copy Order ID" content={sale.platformOrderId} />
          ) : null}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}
