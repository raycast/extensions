import { Action, ActionPanel, Detail, Icon } from "@raycast/api";

import { DetailsInvoice } from "@/components/invoices/DetailsInvoice";
import { SearchInvoices } from "@/components/invoices/SearchInvoices";
import { useInvoices } from "@/hooks/useInvoices";
import { InvoiceObject } from "@/types/invoice";

type Props = Pick<InvoiceObject, "uuid" | "number">;

/** The details of one invoice opened from outside of the list. */
export function ShowInvoice({ uuid, number }: Props) {
  // Loaded as a list, so that the actions can reload it the way they do in the search.
  const { invoicesData, invoicesIsLoading, invoicesError, invoicesMutate } = useInvoices({
    filters: { "q[number_eq]": number ?? "" },
  });

  const invoice = invoicesData.find((invoice) => invoice.uuid === uuid);
  if (invoice) return <DetailsInvoice invoice={invoice} mutateInvoices={invoicesMutate} />;

  const problem = invoicesError
    ? `This invoice could not be loaded: ${invoicesError.message}`
    : "This invoice could not be found in inFakt.";

  return (
    <Detail
      isLoading={invoicesIsLoading}
      markdown={invoicesIsLoading ? "" : `# Invoice ${number}\n\n${problem}`}
      actions={
        <ActionPanel>
          <Action.Push title="Search Invoices" icon={Icon.MagnifyingGlass} target={<SearchInvoices />} />
        </ActionPanel>
      }
    />
  );
}
