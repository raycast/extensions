import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { formatAmount, formatDate, formatTotals, methodIcon, methodName } from "./format";
import { InvoiceForm } from "./invoices";
import { isTestMode, list, Payment, useList, withMollie } from "./mollie";
import { PaymentsList } from "./payments-list";
import { interval, Subscription } from "./subscriptions-list";

export interface Customer {
  id: string;
  name: string | null;
  email: string | null;
  createdAt: string;
  _links: { dashboard: { href: string } };
}

interface Mandate {
  id: string;
  method: string;
  status: "valid" | "pending" | "invalid";
  details?: { consumerName?: string; consumerAccount?: string; cardNumber?: string; cardLabel?: string };
}

/** Everything about one customer. Loaded for the selected one only. */
async function loadCustomer(id: string) {
  const [payments, subscriptions, mandates] = await Promise.all([
    list<Payment>(`/customers/${id}/payments`),
    list<Subscription>(`/customers/${id}/subscriptions`),
    list<Mandate>(`/customers/${id}/mandates`),
  ]);
  return { payments: payments.items, subscriptions: subscriptions.items, mandates: mandates.items };
}

function CustomerDetail({
  customer,
  data,
  isLoading,
}: {
  customer: Customer;
  data?: Awaited<ReturnType<typeof loadCustomer>>;
  isLoading: boolean;
}) {
  const { Label, Separator } = List.Item.Detail.Metadata;
  const paid = data?.payments.filter((p) => p.status === "paid") ?? [];
  const totals: Record<string, number> = {};
  for (const p of paid) {
    const net = Number(p.amount.value) - Number(p.amountRefunded?.value ?? 0);
    totals[p.amount.currency] = (totals[p.amount.currency] ?? 0) + net;
  }
  const last = paid
    .map((p) => p.paidAt ?? p.createdAt)
    .sort()
    .pop();
  const active = data?.subscriptions.filter((s) => s.status === "active") ?? [];
  const mandates = data?.mandates.filter((m) => m.status !== "invalid") ?? [];

  return (
    <List.Item.Detail
      isLoading={isLoading}
      metadata={
        <List.Item.Detail.Metadata>
          {customer.email && <Label title="Email" text={customer.email} />}
          <Label title="Customer since" text={formatDate(customer.createdAt, true)} />
          {data && (
            <>
              <Separator />
              <Label title="Total paid" text={formatTotals(totals)} />
              <Label title="Payments" text={String(paid.length)} />
              {last && <Label title="Last payment" text={formatDate(last, true)} />}
              {active.length > 0 && <Separator />}
              {active.map((s) => (
                <Label
                  key={s.id}
                  title={s.description}
                  text={`${formatAmount(s.amount)} ${interval(s.interval).toLowerCase()}`}
                />
              ))}
              {mandates.length > 0 && <Separator />}
              {mandates.map((m) => (
                <Label
                  key={m.id}
                  title={m.status === "valid" ? "Can be charged" : "Mandate pending"}
                  icon={methodIcon(m.method)}
                  text={
                    m.details?.cardNumber
                      ? `${m.details.cardLabel ?? "Card"} •••• ${m.details.cardNumber}`
                      : (m.details?.consumerAccount ?? methodName(m.method))
                  }
                />
              ))}
            </>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export function CustomersList({ searchText }: { searchText?: string }) {
  const { data: customers = [], isLoading, pagination } = useList<Customer>("/customers");
  const [selected, setSelected] = useState<string | null>(null);
  const [text, setText] = useState(searchText ?? "");
  const { data, isLoading: loadingDetail } = useCachedPromise(
    (id: string, testMode: boolean) => {
      void testMode; // part of the cache key, so test and live data stay apart
      return loadCustomer(id);
    },
    [selected ?? "", isTestMode()],
    { execute: !!selected },
  );

  return (
    <List
      isLoading={isLoading || loadingDetail}
      pagination={pagination}
      isShowingDetail={customers.length > 0}
      searchBarPlaceholder="Search customers"
      searchText={text}
      onSearchTextChange={setText}
      filtering
      onSelectionChange={setSelected}
    >
      <List.EmptyView
        icon={Icon.PersonCircle}
        title={customers.length ? "No matching customers" : "No customers yet"}
      />
      {customers.map((customer) => (
        <List.Item
          key={customer.id}
          id={customer.id}
          title={customer.name || customer.email || customer.id}
          keywords={[customer.email ?? "", customer.id]}
          detail={
            <CustomerDetail
              customer={customer}
              data={customer.id === selected ? data : undefined}
              isLoading={customer.id === selected && loadingDetail}
            />
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="View Payments"
                icon={Icon.List}
                target={<PaymentsList path={`/customers/${customer.id}/payments`} title={customer.name ?? undefined} />}
              />
              <Action.Push
                title="Create Invoice"
                icon={Icon.Receipt}
                shortcut={{ modifiers: ["cmd"], key: "i" }}
                target={<InvoiceForm name={customer.name ?? undefined} email={customer.email ?? undefined} />}
              />
              <Action.OpenInBrowser
                title="Open in Mollie Dashboard"
                url={customer._links.dashboard.href}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <ActionPanel.Section>
                {customer.email && (
                  <Action.CopyToClipboard
                    title="Copy Email"
                    content={customer.email}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                  />
                )}
                <Action.CopyToClipboard
                  title="Copy Customer ID"
                  content={customer.id}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default withMollie(() => <CustomersList />);
