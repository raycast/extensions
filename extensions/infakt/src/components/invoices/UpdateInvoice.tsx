import { useNavigation } from "@raycast/api";

import { ApiInvoice } from "@/api/invoice";
import { InvoiceForm } from "@/components/invoices/InvoiceForm";
import { Mutate } from "@/hooks/useEntities";
import { InvoiceObject } from "@/types/invoice";
import { withToast } from "@/utils/toast";

type Props = {
  invoice: InvoiceObject;
  mutateInvoices: Mutate;
};

export function UpdateInvoice({ invoice, mutateInvoices }: Props) {
  const { pop } = useNavigation();

  return (
    <InvoiceForm
      submitTitle="Update Invoice"
      invoice={invoice}
      onSubmit={async (values) => {
        const isUpdated = await withToast(
          {
            loading: "Updating invoice",
            success: "Successfully updated invoice 🎉",
            failure: "Failed to update invoice 😥",
          },
          () => mutateInvoices(ApiInvoice.update(invoice, { invoice: values })),
        );

        if (isUpdated) pop();
      }}
    />
  );
}
