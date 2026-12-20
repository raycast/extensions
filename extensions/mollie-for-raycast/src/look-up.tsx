import { Action, ActionPanel, Clipboard, Icon, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { BalancesList, Settlement } from "./balances";
import { Customer, CustomersList } from "./customers";
import { formatAmount, parseAmount } from "./format";
import { Invoice, InvoicesList } from "./invoices";
import { listAll, mollie, Payment, PaymentLink, withMollie } from "./mollie";
import { PaymentLinksList } from "./payment-links";
import { PaymentsList } from "./payments-list";

type Found =
  | { kind: "payments"; payments: Payment[]; title: string }
  | { kind: "payout"; settlement: Settlement }
  | { kind: "link"; link: PaymentLink }
  | { kind: "invoice"; invoice: Invoice }
  | { kind: "customer"; customer: Customer }
  | { kind: "customers"; search: string }
  | { kind: "nothing"; query: string };

/** Works out what the text is: an ID, a bank reference, an email or an amount. */
async function find(query: string): Promise<Found> {
  const id = (prefix: string) => query.match(new RegExp(`\\b${prefix}_[A-Za-z0-9]+`))?.[0];
  const reference = query.match(/\b\d{5,}\.\d{4}\.\d{2}\b/)?.[0]; // as on your bank statement
  const email = query.match(/[^\s<>"]+@[^\s<>"]+\.\w+/)?.[0];

  if (id("tr")) {
    const payment = await mollie<Payment>(`/payments/${id("tr")}`);
    return { kind: "payments", payments: [payment], title: payment.description };
  }
  if (id("stl") || reference) {
    return { kind: "payout", settlement: await mollie<Settlement>(`/settlements/${id("stl") ?? reference}`) };
  }
  if (id("pl")) return { kind: "link", link: await mollie<PaymentLink>(`/payment-links/${id("pl")}`) };
  if (id("invoice")) return { kind: "invoice", invoice: await mollie<Invoice>(`/sales-invoices/${id("invoice")}`) };
  if (id("cst")) return { kind: "customer", customer: await mollie<Customer>(`/customers/${id("cst")}`) };
  // ponytail: the API can't search customers by email, so this filters the loaded ones.
  if (email) return { kind: "customers", search: email };

  const amount = parseAmount(query);
  if (amount > 0 && /^[€$£\s\d.,]+$/.test(query.trim())) {
    // ponytail: the latest 500 payments only; the API has no search by amount.
    const payments = (await listAll<Payment>("/payments", 2)).filter((p) => Number(p.amount.value) === amount);
    if (payments.length) return { kind: "payments", payments, title: formatAmount(amount) };
  }
  return { kind: "nothing", query };
}

function Command({ arguments: args }: LaunchProps<{ arguments: Arguments.LookUp }>) {
  const { data, isLoading, error } = usePromise(
    async (query?: string) => find(query || (await Clipboard.readText()) || ""),
    [args.query],
  );

  if (!data) {
    return (
      <List isLoading={isLoading}>
        {error && <List.EmptyView icon={Icon.MagnifyingGlass} title="Nothing found" description={error.message} />}
      </List>
    );
  }
  switch (data.kind) {
    case "payments":
      return <PaymentsList items={data.payments} />;
    case "payout":
      return <BalancesList found={data.settlement} />;
    case "link":
      return <PaymentLinksList found={data.link} />;
    case "invoice":
      return <InvoicesList found={data.invoice} />;
    case "customer":
      return <CustomersList found={data.customer} />;
    case "customers":
      return <CustomersList searchText={data.search} />;
    case "nothing":
      return (
        <List>
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="Nothing found"
            description={
              data.query
                ? `Copy a payment ID, bank reference, email or amount and try again`
                : "Your clipboard is empty"
            }
            actions={
              <ActionPanel>
                <Action.Push title="Search Payments" icon={Icon.List} target={<PaymentsList />} />
              </ActionPanel>
            }
          />
        </List>
      );
  }
}

export default withMollie(Command);
