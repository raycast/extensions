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
import { ErrorView, InvoiceItem } from "./lib/views";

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
  // Both lists must load before "Nothing unpaid" can be true; one failed list would make the other look complete.
  const error = overdue.error ?? sent.error;
  const isLoading = overdue.isLoading || sent.isLoading;
  const retry = () => {
    overdue.revalidate();
    sent.revalidate();
  };
  const total = (list: Invoice[]) => money(list.reduce((sum, i) => sum + (i.total ?? 0), 0));

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by invoice number or customer">
      {error ? (
        <ErrorView error={error} onRetry={retry} />
      ) : (
        !isLoading && (
          <List.EmptyView icon={Icon.CheckCircle} title="Nothing unpaid" description="Every sent invoice is paid." />
        )
      )}
      {!error && (
        <>
          <List.Section
            title="Overdue"
            subtitle={overdue.data.length ? `${overdue.data.length} · ${total(overdue.data)}` : undefined}
          >
            {overdue.data.map((i) => (
              <InvoiceItem key={i.id} invoice={i} customer={i.customer_id ? names.data?.[i.customer_id] : undefined} />
            ))}
          </List.Section>
          <List.Section
            title="Sent"
            subtitle={sent.data.length ? `${sent.data.length} · ${total(sent.data)}` : undefined}
          >
            {sent.data.map((i) => (
              <InvoiceItem key={i.id} invoice={i} customer={i.customer_id ? names.data?.[i.customer_id] : undefined} />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
