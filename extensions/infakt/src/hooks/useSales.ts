import { format, startOfMonth, subMonths } from "date-fns";

import { useInvoices } from "@/hooks/useInvoices";
import { type Amounts, WIDGET_TIME_LIMIT, monthlySales } from "@/utils/widgets";

type Options = {
  today: Date;
  /** How many months to load, the current one included. */
  months: number;
  amounts: Amounts;
  /** Set to false to load nothing. */
  execute?: boolean;
};

export function useSales({ execute, ...options }: Options) {
  const since = format(startOfMonth(subMonths(options.today, options.months - 1)), "yyyy-MM-dd");
  const { invoicesData, ...rest } = useInvoices({
    filters: { "q[invoice_date_gteq]": since },
    loadAll: true,
    timeLimit: WIDGET_TIME_LIMIT,
    execute,
  });

  return { ...rest, salesData: monthlySales(invoicesData, options) };
}
