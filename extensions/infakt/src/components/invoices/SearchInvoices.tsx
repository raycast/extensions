import { useState } from "react";

import { Color, Icon, List } from "@raycast/api";

import { ActionsInvoice } from "@/components/invoices/ActionsInvoice";
import { useClients } from "@/hooks/useClients";
import { Mutate } from "@/hooks/useEntities";
import { useInvoices } from "@/hooks/useInvoices";
import { InvoiceObject } from "@/types/invoice";
import { formatPrice } from "@/utils/formatters";
import { isInKsef, ksefDocumentOf, ksefSummary } from "@/utils/ksef";
import { clientLabel, invoiceClientLabel, matchesSearch } from "@/utils/labels";

export function SearchInvoices() {
  const [searchText, setSearchText] = useState("");
  const [clientId, setClientId] = useState("all");

  const { invoicesIsLoading, invoicesData, invoicesPagination, invoicesMutate } = useInvoices({
    filters: clientId === "all" ? {} : { "q[client_id_eq]": clientId },
    loadAll: searchText !== "",
  });
  const { clientsIsLoading, clientsData } = useClients({ loadAll: true });

  const invoices = invoicesData.filter((invoice) =>
    matchesSearch(searchText, [invoice.number, invoiceClientLabel(invoice)]),
  );

  const sections = [
    { title: "Draft Invoices", invoices: invoices.filter(({ status }) => status === "draft") },
    { title: "Unpaid Invoices", invoices: invoices.filter(({ status }) => status === "sent" || status === "printed") },
    { title: "Paid Invoices", invoices: invoices.filter(({ status }) => status === "paid") },
  ];

  return (
    <List
      isLoading={invoicesIsLoading || clientsIsLoading}
      pagination={invoicesPagination}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search invoices by number or client..."
      searchBarAccessory={
        <List.Dropdown tooltip="Select Client" storeValue={true} onChange={setClientId}>
          <List.Dropdown.Item title="All" value="all" />
          {clientsData.map((client) => (
            <List.Dropdown.Item key={client.id} title={clientLabel(client)} value={String(client.id)} />
          ))}
        </List.Dropdown>
      }
    >
      {sections.map(({ title, invoices }) => (
        <List.Section key={title} title={title} subtitle={String(invoices.length)}>
          {invoices.map((invoice) => (
            <InvoiceListItem key={invoice.uuid} invoice={invoice} mutateInvoices={invoicesMutate} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

type InvoiceListItemProps = {
  invoice: InvoiceObject;
  mutateInvoices: Mutate;
};

function InvoiceListItem({ invoice, mutateInvoices }: InvoiceListItemProps) {
  const ksef = ksefDocumentOf(invoice);

  return (
    <List.Item
      title={invoice.number ?? "No Invoice Number"}
      subtitle={invoiceClientLabel(invoice)}
      icon={{
        source:
          invoice.status === "paid"
            ? Icon.CheckCircle
            : invoice.status === "printed" || invoice.status === "sent"
              ? Icon.CircleProgress50
              : Icon.Circle,
        tintColor:
          invoice.status === "paid"
            ? Color.Green
            : invoice.status === "printed" || invoice.status === "sent"
              ? Color.Orange
              : Color.Red,
      }}
      accessories={[
        ...(ksef
          ? [
              {
                tag: {
                  value: "KSeF",
                  color: ksef.ksef_number ? Color.Green : isInKsef(ksef) ? Color.Orange : Color.Red,
                },
                tooltip: ksefSummary(ksef),
              },
            ]
          : []),
        {
          text: invoice.invoice_date,
          icon: Icon.Calendar,
          tooltip: "Invoice Date",
        },
        {
          text: formatPrice(invoice.gross_price ?? 0, invoice.currency),
          tooltip: "Gross Price",
        },
      ]}
      actions={<ActionsInvoice invoice={invoice} mutateInvoices={mutateInvoices} />}
    />
  );
}
