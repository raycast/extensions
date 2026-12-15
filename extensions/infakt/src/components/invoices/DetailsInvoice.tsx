import { Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { ApiKsef } from "@/api/ksef";
import { ActionsInvoice } from "@/components/invoices/ActionsInvoice";
import { Mutate } from "@/hooks/useEntities";
import { InvoiceObject } from "@/types/invoice";
import { formatPrice } from "@/utils/formatters";
import { isKsefKind, ksefDocumentOf, ksefSummary } from "@/utils/ksef";
import { invoiceClientLabel } from "@/utils/labels";

type DetailsInvoiceProps = {
  invoice: InvoiceObject;
  mutateInvoices: Mutate;
  /** Only for a view pushed from another one. At the root Raycast shows the title of the command. */
  navigationTitle?: string;
};

const fetchKsefStatus = (uuid: string) => ApiKsef.status({ uuid });

export function DetailsInvoice({ invoice: listedInvoice, mutateInvoices, navigationTitle }: DetailsInvoiceProps) {
  // The list may leave KSeF out, and it is only an addition here, so a failure stays silent.
  const asksKsef = isKsefKind(listedInvoice) && !listedInvoice.ksef_number;
  const {
    data: ksefStatus,
    isLoading,
    revalidate,
  } = useCachedPromise(fetchKsefStatus, [listedInvoice.uuid], {
    execute: asksKsef,
    onError: () => {},
  });
  // The actions reload only the list, and this view has to notice that the invoice was sent.
  const mutate: Mutate = async (...args) => {
    try {
      return await mutateInvoices(...args);
    } finally {
      if (asksKsef) revalidate();
    }
  };
  const invoice = ksefStatus ? { ...listedInvoice, ksef_data: ksefStatus } : listedInvoice;
  const ksef = ksefDocumentOf(invoice);

  let markdown = `# Invoice ${invoice?.number}

## Client
${invoiceClientLabel(invoice)}`;

  if (invoice?.client_street && invoice?.client_street_number && invoice?.client_post_code && invoice?.client_city) {
    markdown += `\n\n${invoice.client_street} ${invoice.client_street_number}${
      invoice?.client_flat_number ? `/${invoice?.client_flat_number}` : ""
    }\n\n${invoice.client_post_code} ${invoice.client_city}`;
  }

  if (invoice?.client_tax_code) {
    markdown += `\n\nNIP: **${invoice.client_tax_code}**`;
  }

  markdown += `\n\n## Items`;

  if (invoice?.services) {
    invoice.services.forEach((service) => {
      markdown += `\n\n- ${service.name}:\n`;

      if (service.net_price) {
        markdown += `  - Net Price: ${formatPrice(service.net_price, invoice.currency)}\n`;
      }

      if (service.tax_price) {
        markdown += `  - Vat Price: ${formatPrice(service.tax_price, invoice.currency)}\n`;
      }

      if (service.gross_price) {
        markdown += `  - Gross Price: ${formatPrice(service.gross_price, invoice.currency)}\n`;
      }
    });

    markdown += `\n\n## Summary`;

    if (invoice?.net_price) {
      markdown += `\n\n- Net Price: ${formatPrice(invoice.net_price, invoice.currency)}`;
    }

    if (invoice?.tax_price) {
      markdown += `\n\n- Vat Price: ${formatPrice(invoice.tax_price, invoice.currency)}`;
    }

    if (invoice?.gross_price) {
      markdown += `\n\n- Gross Price: ${formatPrice(invoice.gross_price, invoice.currency)}`;
    }
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={navigationTitle}
      actions={<ActionsInvoice invoice={invoice} mutateInvoices={mutate} />}
      metadata={
        <Detail.Metadata>
          {invoice?.invoice_date ? (
            <Detail.Metadata.Label title="Invoice Date" icon={Icon.Calendar} text={invoice.invoice_date} />
          ) : null}

          {invoice?.sale_date ? (
            <Detail.Metadata.Label title="Sale Date" icon={Icon.Calendar} text={invoice.sale_date} />
          ) : null}

          {invoice?.payment_date ? (
            <Detail.Metadata.Label title="Payment Date" icon={Icon.Calendar} text={invoice.payment_date} />
          ) : null}

          <Detail.Metadata.Separator />

          {invoice?.bank_name ? (
            <Detail.Metadata.TagList title="Bank Name">
              <Detail.Metadata.TagList.Item text={invoice.bank_name} />
            </Detail.Metadata.TagList>
          ) : null}

          {invoice?.bank_account ? (
            <Detail.Metadata.TagList title="Bank Account">
              <Detail.Metadata.TagList.Item text={invoice.bank_account} />
            </Detail.Metadata.TagList>
          ) : null}

          {invoice?.currency ? (
            <Detail.Metadata.TagList title="Currency">
              <Detail.Metadata.TagList.Item text={invoice.currency} />
            </Detail.Metadata.TagList>
          ) : null}

          {ksef ? <Detail.Metadata.Label title="KSeF" icon={Icon.Building} text={ksefSummary(ksef)} /> : null}

          <Detail.Metadata.Separator />

          {invoice?.seller_signature ? (
            <Detail.Metadata.TagList title="Seller Signature">
              <Detail.Metadata.TagList.Item text={invoice.seller_signature} />
            </Detail.Metadata.TagList>
          ) : null}
        </Detail.Metadata>
      }
    />
  );
}
