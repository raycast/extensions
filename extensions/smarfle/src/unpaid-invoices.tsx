import { Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import {
  Invoice,
  ListResponse,
  authHeaders,
  listUrl,
  mapList,
  money,
  parseResponse,
  useCustomerNames,
} from "./lib/smarfle";
import { InvoiceItem } from "./lib/views";

function useInvoices(status: "overdue" | "sent") {
  return useFetch(listUrl("/invoices", { status }), {
    headers: authHeaders(),
    parseResponse,
    mapResult: (r: ListResponse<Invoice>) => mapList(r),
    keepPreviousData: true,
    initialData: [] as Invoice[],
  });
}

export default function Command() {
  const overdue = useInvoices("overdue");
  const sent = useInvoices("sent");
  const names = useCustomerNames([...overdue.data, ...sent.data].map((i) => i.customer_id));
  const total = (list: Invoice[]) => money(list.reduce((sum, i) => sum + (i.total ?? 0), 0));

  return (
    <List isLoading={overdue.isLoading || sent.isLoading} searchBarPlaceholder="Filter by invoice number or customer">
      <List.EmptyView icon={Icon.CheckCircle} title="Nothing unpaid" description="Every sent invoice is paid." />
      <List.Section
        title="Overdue"
        subtitle={overdue.data.length ? `${overdue.data.length} · ${total(overdue.data)}` : undefined}
      >
        {overdue.data.map((i) => (
          <InvoiceItem key={i.id} invoice={i} customer={i.customer_id ? names.data?.[i.customer_id] : undefined} />
        ))}
      </List.Section>
      <List.Section title="Sent" subtitle={sent.data.length ? `${sent.data.length} · ${total(sent.data)}` : undefined}>
        {sent.data.map((i) => (
          <InvoiceItem key={i.id} invoice={i} customer={i.customer_id ? names.data?.[i.customer_id] : undefined} />
        ))}
      </List.Section>
    </List>
  );
}
