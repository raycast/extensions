import { Icon, Keyboard, launchCommand, LaunchType, MenuBarExtra, open, openExtensionPreferences } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";

import { CrosslyError, webUrl } from "./lib/api";
import { formatMoney, saleNet, totalsByCurrency } from "./lib/format";
import { usePlatformNames } from "./lib/hooks";
import { loadSales } from "./lib/sales";

const RECENT = 8;

async function showRecentSales() {
  try {
    await launchCommand({ name: "recent-sales", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Recent Sales" });
  }
}

export default function TodaysSales() {
  const platformName = usePlatformNames();
  const { data, isLoading, error } = useCachedPromise(() => loadSales("today", RECENT), [], {
    keepPreviousData: true,
    // A menu bar refresh runs every 10 minutes in the background: no failure toasts.
    onError: () => undefined,
  });

  const sales = (data?.sales ?? []).filter((s) => !s.cancelledAt);
  const totals = totalsByCurrency(sales);
  const primary = totals[0];
  const authError = error instanceof CrosslyError && error.isAuth;
  const title = primary ? formatMoney(primary.net, primary.currency) : error && !data ? undefined : formatMoney(0);

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: "crossly-icon.png" }}
      title={title}
      tooltip="Crossly: today's net profit"
    >
      {error && !data ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={authError ? "Invalid Crossly token" : `Couldn't load sales: ${error.message}`}
            icon={Icon.Warning}
          />
          <MenuBarExtra.Item title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section title="Today">
        {totals.length === 0 && !error ? <MenuBarExtra.Item title="No sales yet today" /> : null}
        {totals.map((t) => (
          <MenuBarExtra.Item
            key={t.currency}
            title={`Net ${formatMoney(t.net, t.currency)}`}
            subtitle={`${t.count} sale${t.count === 1 ? "" : "s"} · revenue ${formatMoney(t.revenue, t.currency)} · fees ${formatMoney(t.fees, t.currency)}`}
            icon={Icon.BankNote}
          />
        ))}
      </MenuBarExtra.Section>
      {sales.length > 0 ? (
        <MenuBarExtra.Section title="Latest Sales">
          {sales.slice(0, RECENT).map((sale) => {
            const currency = sale.currency || "USD";
            const net = saleNet(sale);
            const name = (sale.listingId && data?.titles[sale.listingId]) || "Untitled item";
            return (
              <MenuBarExtra.Item
                key={sale.id}
                title={name.length > 40 ? `${name.slice(0, 39)}…` : name}
                subtitle={`${platformName(sale.platform)} · ${net >= 0 ? "+" : ""}${formatMoney(net, currency)}`}
                onAction={() =>
                  open(sale.orderId ? `${webUrl()}/orders/${sale.orderId}` : `${webUrl()}/sales/${sale.id}`)
                }
              />
            );
          })}
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Show Recent Sales"
          icon={Icon.List}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={showRecentSales}
        />
        <MenuBarExtra.Item title="Open Crossly" icon={Icon.Globe} onAction={() => open(`${webUrl()}/sales`)} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
