import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { freeAgentWebUrl, launch, useFreeAgentWidget } from "../hooks/useFreeAgentWidget";
import { fetchOpenInvoices, getCompanyInfo } from "../services/freeagent";
import { getContactUrl, getInvoiceUrl } from "../utils/formatting";
import { daysUntil, formatWhole, relativeDue, shortDue } from "../utils/widgets";

async function loadUnpaidInvoices(token: string) {
  const [company, invoices] = await Promise.all([getCompanyInfo(token), fetchOpenInvoices(token)]);

  return {
    subdomain: company.subdomain,
    // Earliest due date first, so the most overdue lead and narrow cards keep them.
    invoices: invoices
      .filter((invoice) => Number(invoice.due_value) > 0)
      .sort((a, b) => a.due_on.localeCompare(b.due_on))
      .slice(0, 12)
      .map((invoice) => ({
        id: invoice.url,
        reference: invoice.reference,
        client: invoice.contact_name,
        amount: formatWhole(invoice.currency, Number(invoice.due_value)),
        dueOn: invoice.due_on,
        invoiceUrl: getInvoiceUrl(invoice, company),
        contactUrl: getContactUrl(invoice.contact, company),
      })),
  };
}

export default function UnpaidInvoices() {
  const { data, isLoading, emptyState, setupAction, reloadAction } = useFreeAgentWidget(
    "unpaid-invoices",
    loadUnpaidInvoices,
  );

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {setupAction}
          <Action title="Open Invoices" icon={Icon.Document} onAction={() => launch("list-invoices")} />
          {data && <Action.OpenInBrowser title="Open in Browser" url={freeAgentWebUrl(data.subdomain, "/invoices")} />}
          {reloadAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...(emptyState ?? { title: "Nothing outstanding", subtitle: "Every invoice is paid" })} />
      {data?.invoices.map((invoice) => {
        const days = daysUntil(invoice.dueOn);
        const isOverdue = days < 0;
        return (
          <Widget.List.Item
            key={invoice.id}
            id={invoice.id}
            // Accessories never shrink, so the row stays short: client, amount, days.
            title={invoice.client}
            icon={{
              value: { source: Icon.Document, tintColor: isOverdue ? Color.Red : Color.SecondaryText },
              tooltip: invoice.reference,
            }}
            accessories={[
              { text: invoice.amount },
              {
                text: { value: shortDue(days), color: isOverdue ? Color.Red : undefined },
                icon: isOverdue ? { source: Icon.Warning, tintColor: Color.Red } : undefined,
                tooltip: `${relativeDue(days)} (${invoice.dueOn})`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Invoice" url={invoice.invoiceUrl} />
                <Action.CopyToClipboard title="Copy Reference" content={invoice.reference} />
                <Action.OpenInBrowser title="Open Contact" icon={Icon.Person} url={invoice.contactUrl} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
