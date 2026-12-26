import {
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { CrosslyError, webUrl } from "./lib/api";
import { formatMoney, saleNet, totalsByCurrency } from "./lib/format";
import { usePlatformNames } from "./lib/hooks";
import { loadSales } from "./lib/sales";

const RECENT = 8;

async function showRecentSales() {
  try {
    await launchCommand({ name: "recent-sales", type: LaunchType.UserInitiated });
  } catch {
    // Menu bar commands run in a background session, where a toast is not shown: use a HUD.
    await showHUD("Couldn't open Recent Sales");
  }
}

/** Menu bar items at the same level need distinct titles, or their actions do not run correctly. */
function distinctTitles(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const short = name.length > 40 ? `${name.slice(0, 39)}…` : name;
    // A real title can itself end in " (2)", so check every candidate against the titles already given out.
    let title = short;
    for (let n = 2; used.has(title); n++) title = `${short} (${n})`;
    used.add(title);
    return title;
  });
}

export default function TodaysSales() {
  const platformName = usePlatformNames();
  const { data, isLoading, error } = useCachedPromise(() => loadSales("today", RECENT), [], {
    keepPreviousData: true,
    // A menu bar refresh runs every 10 minutes in the background: no failure toasts.
    onError: () => undefined,
  });

  const sales = (data?.sales ?? []).filter((s) => !s.cancelledAt);
  const latest = sales.slice(0, RECENT);
  const latestTitles = distinctTitles(
    latest.map((sale) => (sale.listingId && data?.titles[sale.listingId]) || "Untitled item"),
  );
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
          {latest.map((sale, i) => {
            const currency = sale.currency || "USD";
            const net = saleNet(sale);
            return (
              <MenuBarExtra.Item
                key={sale.id}
                title={latestTitles[i]}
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
