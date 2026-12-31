import { useInvoices } from "@/hooks/useInvoices";
import { WIDGET_TIME_LIMIT, unpaidInvoices } from "@/utils/widgets";

const UNPAID = { "q[paid_date_null]": "true" };

export function useUnpaidInvoices() {
  const { invoicesData, ...rest } = useInvoices({ filters: UNPAID, loadAll: true, timeLimit: WIDGET_TIME_LIMIT });

  return { ...rest, unpaidInvoicesData: unpaidInvoices(invoicesData) };
}
