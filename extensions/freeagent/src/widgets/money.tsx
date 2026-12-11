import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { freeAgentWebUrl, launch, useFreeAgentWidget } from "../hooks/useFreeAgentWidget";
import { fetchBankAccounts, fetchOpenInvoices, fetchTimeslipsFiltered, getCompanyInfo } from "../services/freeagent";
import { bankAccountsInBalance, formatWhole, invoiceTotals, plural, unbilledTotals } from "../utils/widgets";

async function loadMoney(token: string) {
  const [company, accounts, invoices, unbilled] = await Promise.all([
    getCompanyInfo(token),
    fetchBankAccounts(token),
    fetchOpenInvoices(token),
    fetchTimeslipsFiltered(token, { view: "unbilled", nested: true }),
  ]);
  const currency = company.currency;
  const inBalance = bankAccountsInBalance(accounts, currency);

  // Only the totals are returned, so the cached card stays small.
  return {
    subdomain: company.subdomain,
    currency,
    bank: inBalance.reduce((sum, account) => sum + Number(account.current_balance), 0),
    bankTooltip: inBalance
      .map((account) => `${account.name}: ${formatWhole(currency, Number(account.current_balance))}`)
      .join("\n"),
    invoices: invoiceTotals(invoices, currency),
    unbilled: unbilledTotals(unbilled, company.currency),
  };
}

export default function Money() {
  const { data, isLoading, isStale, emptyState, setupAction, reloadAction } = useFreeAgentWidget("money", loadMoney);

  const money = (amount: number) => formatWhole(data?.currency ?? "GBP", amount);
  const invoices = data?.invoices;
  const foreign = invoices?.foreignCount ? ` (${invoices.foreignCount} in other currencies, not included)` : "";
  const openInvoices = (
    <ActionPanel>
      <Action title="Open Invoices" icon={Icon.Document} onAction={() => launch("list-invoices")} />
    </ActionPanel>
  );

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {setupAction}
          {data && <Action.OpenInBrowser title="Open Dashboard" url={freeAgentWebUrl(data.subdomain)} />}
          {reloadAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...(emptyState ?? { title: "No figures yet" })} />
      {data &&
        invoices && [
          <Widget.Stats.Item
            key="bank"
            id="bank"
            title="In the bank"
            value={money(data.bank)}
            tooltip={data.bankTooltip}
            isStale={isStale}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Banking"
                  icon={Icon.BankNote}
                  url={freeAgentWebUrl(data.subdomain, "/bank_accounts")}
                />
              </ActionPanel>
            }
          />,
          <Widget.Stats.Item
            key="owed"
            id="owed"
            title="Owed to you"
            value={money(invoices.owedValue)}
            tooltip={plural(invoices.owedCount, "unpaid invoice") + foreign}
            isStale={isStale}
            actions={openInvoices}
          />,
          <Widget.Stats.Item
            key="overdue"
            id="overdue"
            title="Overdue"
            value={money(invoices.overdueValue)}
            fraction={invoices.owedValue > 0 ? invoices.overdueValue / invoices.owedValue : undefined}
            color={Color.Red}
            tooltip={`${plural(invoices.overdueCount, "overdue invoice")}, as a share of what you're owed`}
            isStale={isStale}
            actions={openInvoices}
          />,
          <Widget.Stats.Item
            key="unbilled"
            id="unbilled"
            title="Unbilled time"
            value={money(data.unbilled.value)}
            tooltip={`${Number(data.unbilled.hours.toFixed(2))}h of billable time not yet invoiced${data.unbilled.foreignCount ? `, excluding ${plural(data.unbilled.foreignCount, "timeslip")} in other currencies` : ""}`}
            isStale={isStale}
            actions={
              <ActionPanel>
                <Action title="Open Timeslips" icon={Icon.Clock} onAction={() => launch("list-timeslips")} />
              </ActionPanel>
            }
          />,
        ]}
    </Widget.Stats>
  );
}
