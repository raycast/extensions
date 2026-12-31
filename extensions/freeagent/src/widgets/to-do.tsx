import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { freeAgentWebUrl, launch, useFreeAgentWidget } from "../hooks/useFreeAgentWidget";
import { fetchBankAccounts, fetchOpenInvoices, fetchTimelineItems, getCompanyInfo } from "../services/freeagent";
import { urgencyColor } from "../utils/formatting";
import {
  daysUntil,
  formatWhole,
  invoiceTotals,
  plural,
  relativeDue,
  shortDue,
  taxTitle,
  transactionsToExplain,
} from "../utils/widgets";

type ToDo =
  | { id: string; kind: "invoices" | "bank"; title: string; amount?: string; tooltip?: string }
  | { id: string; kind: "tax"; title: string; nature: string; amount?: string; dueOn: string; isPersonal: boolean };

async function loadToDo(token: string) {
  const [company, accounts, invoices, timeline] = await Promise.all([
    getCompanyInfo(token),
    fetchBankAccounts(token),
    fetchOpenInvoices(token),
    fetchTimelineItems(token),
  ]);
  const items: ToDo[] = [];
  const deadlines: ToDo[] = [...timeline]
    .sort((a, b) => a.dated_on.localeCompare(b.dated_on))
    .map((item) => ({
      id: `tax-${item.dated_on}-${item.nature}-${item.description}-${item.is_personal ? "personal" : "company"}`,
      kind: "tax",
      title: taxTitle(item.description, item.nature),
      nature: `${item.nature}: ${item.description}`,
      amount: item.amount_due ? formatWhole(company.currency, Number(item.amount_due)) : undefined,
      dueOn: item.dated_on,
      isPersonal: item.is_personal,
    }));
  // Deadlines within a week outrank the standing to-dos, so narrow cards show them.
  const isUrgent = (item: ToDo) => item.kind === "tax" && daysUntil(item.dueOn) <= 7;
  items.push(...deadlines.filter(isUrgent));

  const { overdueCount, overdueValue, foreignCount } = invoiceTotals(invoices, company.currency);
  if (overdueCount > 0) {
    items.push({
      id: "overdue-invoices",
      kind: "invoices",
      title: `${plural(overdueCount, "invoice")} overdue`,
      amount: overdueValue > 0 ? formatWhole(company.currency, overdueValue) : undefined,
      tooltip: foreignCount > 0 ? "Excludes invoices in other currencies" : undefined,
    });
  }

  const toExplain = transactionsToExplain(accounts);
  if (toExplain > 0) {
    items.push({ id: "explain", kind: "bank", title: `${plural(toExplain, "transaction")} to explain` });
  }

  items.push(...deadlines.filter((item) => !isUrgent(item)));

  return { subdomain: company.subdomain, items: items.slice(0, 12) };
}

// A plain function, not a component, so the template's children are Widget.List.Items.
function renderToDo(item: ToDo) {
  if (item.kind === "tax") {
    const days = daysUntil(item.dueOn);
    const color = urgencyColor(days);
    return (
      <Widget.List.Item
        key={item.id}
        id={item.id}
        title={item.title}
        icon={{
          // Payments and filings can share a title (a VAT return has both), so the icon tells them apart.
          value: { source: item.nature.includes("Payment") ? Icon.Coins : Icon.Upload, tintColor: color },
          tooltip: `${item.isPersonal ? "Personal" : "Company"} ${item.nature}`,
        }}
        accessories={[
          ...(item.amount ? [{ text: item.amount }] : []),
          {
            text: { value: shortDue(days), color: days <= 7 ? color : undefined },
            icon: days < 0 ? { source: Icon.Warning, tintColor: color } : undefined,
            tooltip: `${relativeDue(days)} (${item.dueOn})`,
          },
        ]}
        actions={
          <ActionPanel>
            <Action title="Open Tax Timeline" icon={Icon.Calendar} onAction={() => launch("list-timeline")} />
          </ActionPanel>
        }
      />
    );
  }

  const isInvoices = item.kind === "invoices";
  return (
    <Widget.List.Item
      key={item.id}
      id={item.id}
      title={item.title}
      icon={{ source: isInvoices ? Icon.Document : Icon.BankNote, tintColor: isInvoices ? Color.Red : Color.Orange }}
      accessories={
        item.amount ? [{ text: { value: item.amount, color: Color.Red }, tooltip: item.tooltip }] : undefined
      }
      actions={
        <ActionPanel>
          {isInvoices ? (
            <Action title="Open Invoices" icon={Icon.Document} onAction={() => launch("list-invoices")} />
          ) : (
            <Action
              title="Explain Transactions"
              icon={Icon.BankNote}
              onAction={() => launch("list-unexplained-transactions")}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function ToDo() {
  const { data, isLoading, emptyState, setupAction, reloadAction } = useFreeAgentWidget("to-do", loadToDo);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {setupAction}
          {data && <Action.OpenInBrowser title="Open Dashboard" url={freeAgentWebUrl(data.subdomain)} />}
          {reloadAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...(emptyState ?? { title: "All caught up", subtitle: "Nothing due in FreeAgent" })} />
      {data?.items.map(renderToDo)}
    </Widget.List>
  );
}
