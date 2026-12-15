import { Form, useNavigation } from "@raycast/api";

import { ApiInvoice } from "@/api/invoice";
import { InvoiceForm } from "@/components/invoices/InvoiceForm";
import { Mutate } from "@/hooks/useEntities";
import { ClientObject } from "@/types/client";
import { InvoiceObject } from "@/types/invoice";
import { openListAfterSaving } from "@/utils/commands";
import { withToast } from "@/utils/toast";

type Props = {
  draftValues?: Form.Values;
  /** Set when the invoice is created from the list of clients. */
  client?: ClientObject;
  /** Set when a similar invoice is issued from the list. */
  similarTo?: { invoice: InvoiceObject; mutateInvoices: Mutate };
};

export function CreateInvoice({ draftValues, client, similarTo }: Props) {
  const { pop } = useNavigation();

  return (
    <InvoiceForm
      submitTitle="Create Invoice"
      draftValues={draftValues}
      client={client}
      template={similarTo?.invoice}
      onSubmit={async (invoice) => {
        const isCreated = await withToast(
          {
            loading: "Adding invoice",
            success: "Successfully created invoice 🎉",
            failure: "Failed to create invoice 😥",
          },
          () => {
            const creation = ApiInvoice.create({ invoice });
            return similarTo ? similarTo.mutateInvoices(creation) : creation;
          },
        );
        if (!isCreated) return;

        if (similarTo) pop();
        else await openListAfterSaving("search_invoices", "The invoice was created");
      }}
    />
  );
}
