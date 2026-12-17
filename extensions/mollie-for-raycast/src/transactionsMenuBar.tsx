import { Color, getPreferenceValues, Icon, LocalStorage, MenuBarExtra, open, Keyboard } from "@raycast/api";
import { runAppleScript, useCachedPromise } from "@raycast/utils";
import { formatAmount, formatTotals, formatWhen, methodIcon } from "./format";
import { Balance, isTestMode, launch, listPaidSince, mollie, Payment, startOfDay, summary, withMollie } from "./mollie";

async function load(testMode: boolean) {
  void testMode; // part of the cache key, so test and live data stay apart
  const [payments, balance] = await Promise.all([
    listPaidSince(startOfDay(7)),
    mollie<Balance>("/balances/primary").catch(() => undefined),
  ]);
  if (getPreferenceValues<Preferences.TransactionsMenuBar>().notify) {
    await notifyNew(payments).catch((error) => console.error("Couldn't show notification", error));
  }
  return { payments, balance };
}

/** A macOS notification per payment paid since the last refresh. The first run only remembers where it is. */
async function notifyNew(payments: Payment[]) {
  const key = `last-paid-at-${isTestMode() ? "test" : "live"}`;
  const paid = payments.filter((p) => p.paidAt).sort((a, b) => b.paidAt!.localeCompare(a.paidAt!));
  const seen = await LocalStorage.getItem<string>(key);
  const newest = paid[0]?.paidAt ?? new Date().toISOString();
  if (!seen || newest > seen) await LocalStorage.setItem(key, newest);
  if (!seen) return;
  const fresh = paid.filter((p) => p.paidAt! > seen);
  // Up to three get their own notification; more than that become one, so none go unmentioned.
  if (fresh.length > 3) {
    const totals: Record<string, number> = {};
    for (const p of fresh) totals[p.amount.currency] = (totals[p.amount.currency] ?? 0) + Number(p.amount.value);
    return notify(`${fresh.length} new payments`, `${formatTotals(totals)} received`);
  }
  for (const payment of fresh)
    await notify(payment.description || "New payment", `${formatAmount(payment.amount)} received`);
}

// Text goes in as arguments, never into the script itself
const notify = (text: string, title: string) =>
  runAppleScript("on run argv\n display notification (item 1 of argv) with title (item 2 of argv)\nend run", [
    text,
    title,
  ]);

function Command() {
  const { showAmount } = getPreferenceValues<Preferences.TransactionsMenuBar>();
  const { data, isLoading, error } = useCachedPromise(load, [isTestMode()], {
    keepPreviousData: true,
    onError: () => {},
  });

  const payments = data?.payments ?? [];
  const { today, yesterday, week, currency, change } = summary(payments, data?.balance?.currency);
  const todayTotal = today.totals[currency] ?? 0;
  const latest = payments
    .filter((p) => p.paidAt)
    .sort((a, b) => b.paidAt!.localeCompare(a.paidAt!))
    .slice(0, 5);

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={showAmount && data ? undefined : { source: Icon.Coins, tintColor: Color.PrimaryText }}
      title={showAmount && data ? formatAmount(todayTotal, currency) : undefined}
      tooltip={`Mollie revenue today: ${formatTotals(today.totals, currency)}`}
    >
      {error && <MenuBarExtra.Item icon={Icon.Warning} title="Couldn't reach Mollie" subtitle={error.message} />}
      <MenuBarExtra.Section title="Revenue">
        <MenuBarExtra.Item
          title={formatTotals(today.totals, currency)}
          subtitle={[
            "Today",
            `${today.count} ${today.count === 1 ? "payment" : "payments"}`,
            change !== undefined && `${change >= 0 ? "+" : "−"}${Math.abs(change)}% vs yesterday`,
          ]
            .filter(Boolean)
            .join(" · ")}
          tooltip="Compared to yesterday at this time"
          onAction={launch("revenue")}
        />
        <MenuBarExtra.Item
          title={formatTotals(yesterday.totals, currency)}
          subtitle="Yesterday"
          onAction={launch("revenue")}
        />
        <MenuBarExtra.Item
          title={formatTotals(week.totals, currency)}
          subtitle="Last 7 days"
          onAction={launch("revenue")}
        />
      </MenuBarExtra.Section>
      {latest.length > 0 && (
        <MenuBarExtra.Section title="Latest payments">
          {latest.map((payment) => (
            <MenuBarExtra.Item
              key={payment.id}
              icon={methodIcon(payment.method)}
              title={formatAmount(payment.amount)}
              subtitle={`${payment.description || "No description"} · ${formatWhen(payment.paidAt!)}`}
              onAction={() => open(payment._links.dashboard.href)}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      {data?.balance && (
        <MenuBarExtra.Section title="Balance">
          <MenuBarExtra.Item
            title={formatAmount(data.balance.availableAmount)}
            subtitle="Available"
            onAction={launch("balances")}
          />
          <MenuBarExtra.Item
            title={formatAmount(data.balance.pendingAmount)}
            subtitle="Pending"
            onAction={launch("balances")}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Create Payment Link"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={launch("create-payment-link")}
        />
        <MenuBarExtra.Item
          title="Search Payments"
          icon={Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={launch("payments-list")}
        />
        <MenuBarExtra.Item
          title="Open Dashboard"
          icon={Icon.Globe}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => open("https://my.mollie.com/dashboard")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

export default withMollie(Command);
