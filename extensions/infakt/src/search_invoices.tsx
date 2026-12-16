import { LaunchProps } from "@raycast/api";

import { SearchInvoices } from "@/components/invoices/SearchInvoices";
import { ShowInvoice } from "@/components/invoices/ShowInvoice";
import { InvoiceLaunchContext } from "@/types/widget";

export default function Command({ launchContext }: LaunchProps<{ launchContext?: InvoiceLaunchContext }>) {
  return launchContext?.invoice ? <ShowInvoice {...launchContext.invoice} /> : <SearchInvoices />;
}
