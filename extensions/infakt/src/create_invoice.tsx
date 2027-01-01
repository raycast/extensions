import { LaunchProps } from "@raycast/api";

import { CreateInvoice } from "@/components/invoices/CreateInvoice";

export default function Command({ draftValues }: LaunchProps) {
  return <CreateInvoice draftValues={draftValues} />;
}
