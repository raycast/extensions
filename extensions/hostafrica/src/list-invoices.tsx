import { BillingApi } from "@hostafrica/ha-sdk-typescript";
import { useCachedPromise } from "@raycast/utils";
import { CONFIG, OpenInHostAfrica } from "./hostafrica";
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useState } from "react";

export default function ListInvoices() {
  const { isLoading, data: invoices } = useCachedPromise(async () => {
    const api = new BillingApi(CONFIG);
    const res = await api.listInvoices();
    return res.data.invoices;
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search up any invoice">
      {!isLoading && !invoices?.length ? (
        <List.EmptyView
          icon={Icon.CreditCard}
          title="You don't have any invoices yet"
          description="Invoices will appear here once an order is placed or a renewal invoice is issued."
        />
      ) : (
        invoices?.map((invoice) => (
          <List.Item
            key={invoice.invoiceId}
            title={`#${invoice.invoiceId}`}
            accessories={[
              { tag: { value: invoice.status, color: invoice.status === "Paid" ? Color.Green : undefined } },
            ]}
            subtitle={`$${invoice.grandTotal}`}
            actions={
              <ActionPanel>
                <Action.Push
                  icon={Icon.Receipt}
                  title="View Invoice"
                  target={<ViewInvoice invoiceId={invoice.invoiceId} />}
                />
                <OpenInHostAfrica route={`billing/invoice/${invoice.invoiceId}`} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function ViewInvoice({ invoiceId }: { invoiceId: string }) {
  const [isShowingDetail, setIsShowingDetail] = useState(true);
  const { isLoading, data: invoice } = useCachedPromise(
    async (id: string) => {
      const api = new BillingApi(CONFIG);
      const res = await api.getInvoiceDetails({ getInvoiceDetailsRequestContent: { invoiceId: id } });
      return res.data.invoice;
    },
    [invoiceId],
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={isShowingDetail}
      onSelectionChange={(id) => setIsShowingDetail(id === "details")}
    >
      {invoice?.date && (
        <List.Item
          id="details"
          title={`Tax Invoice #${invoice?.invoiceId}`}
          detail={
            <List.Item.Detail
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Invoice Date" text={new Date(invoice.date).toDateString()} />
                </List.Item.Detail.Metadata>
              }
            />
          }
        />
      )}
      <List.Section title="Invoice Items">
        {invoice?.items.map((item) => (
          <List.Item
            key={item.id}
            title={`${item.description}${item.taxed ? "*" : ""}`}
            accessories={[{ text: `$${item.amount}` }]}
          />
        ))}
      </List.Section>
      <List.Section title="Transactions">
        {invoice?.transactions.map((transaction) => (
          <List.Item
            key={transaction.id}
            title={String(transaction.transId)}
            accessories={[{ tag: transaction.gateway }, { text: `$${transaction.amountIn}` }]}
          />
        ))}
      </List.Section>
    </List>
  );
}
