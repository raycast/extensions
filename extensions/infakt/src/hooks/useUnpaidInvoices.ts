import { useInvoices } from "@/hooks/useInvoices";
import { unpaidInvoices } from "@/utils/widgets";

const UNPAID = { "q[paid_date_null]": "true" };

export function useUnpaidInvoices() {
  const { invoicesData, ...rest } = useInvoices({ filters: UNPAID, loadAll: true });

  return { ...rest, unpaidInvoicesData: unpaidInvoices(invoicesData) };
}
