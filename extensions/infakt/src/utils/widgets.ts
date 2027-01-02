import { addDays, differenceInCalendarDays, differenceInCalendarMonths, format, parseISO } from "date-fns";

import type { InvoiceObject } from "@/types/invoice";
import { parsePrice } from "@/utils/money";

export type WidgetInvoice = Pick<InvoiceObject, "uuid" | "status"> &
  Partial<
    Pick<
      InvoiceObject,
      "kind" | "currency" | "invoice_date" | "payment_date" | "paid_date" | "net_price" | "gross_price" | "left_to_pay"
    >
  > & { advance_price?: number | null };

const DEFAULT_CURRENCY = "PLN";
const DUE_SOON_DAYS = 7;

/** Raycast stops a widget after 30 seconds. This leaves it time to show what went wrong. */
export const WIDGET_TIME_LIMIT = 20_000;

const toApiDate = (date: Date) => format(date, "yyyy-MM-dd");

/** What the client still has to pay, in grosze. */
export function amountDue({ kind, advance_price, left_to_pay, gross_price }: WidgetInvoice) {
  // The other prices of an advance invoice are those of the whole order.
  if (kind === "advance" && advance_price) return advance_price;
  return left_to_pay ?? gross_price ?? 0;
}

/** Issued invoices that wait for a payment, the oldest due date first. */
export function unpaidInvoices<T extends WidgetInvoice>(invoices: T[]) {
  return invoices
    .filter(
      (invoice) =>
        !invoice.paid_date &&
        (invoice.status === "sent" || invoice.status === "printed") &&
        invoice.kind !== "proforma" &&
        amountDue(invoice) > 0,
    )
    .sort((a, b) => (a.payment_date ?? "9999").localeCompare(b.payment_date ?? "9999"));
}

export function dueLabel({ payment_date }: Pick<WidgetInvoice, "payment_date">, today: Date) {
  if (!payment_date) return { text: "no due date", isOverdue: false };

  const days = differenceInCalendarDays(parseISO(payment_date), today);
  if (days < 0) return { text: days === -1 ? "1 day overdue" : `${-days} days overdue`, isOverdue: true };
  return { text: days === 0 ? "due today" : days === 1 ? "due tomorrow" : `due in ${days} days`, isOverdue: false };
}

/** Amounts in different currencies cannot be added up, so each currency has its own. */
function byCurrency<T extends WidgetInvoice>(invoices: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const invoice of invoices) {
    const currency = invoice.currency || DEFAULT_CURRENCY;
    groups.set(currency, [...(groups.get(currency) ?? []), invoice]);
  }
  return [...groups].sort(([a], [b]) => Number(b === DEFAULT_CURRENCY) - Number(a === DEFAULT_CURRENCY));
}

const sumDue = (invoices: WidgetInvoice[]) => ({
  amount: invoices.reduce((total, invoice) => total + amountDue(invoice), 0),
  count: invoices.length,
});

/** The totals of unpaid invoices in each currency. */
export function receivables(unpaid: WidgetInvoice[], today: Date) {
  const start = toApiDate(today);
  const end = toApiDate(addDays(today, DUE_SOON_DAYS));

  return byCurrency(unpaid).map(([currency, invoices]) => ({
    currency,
    overdue: sumDue(invoices.filter(({ payment_date }) => payment_date && payment_date < start)),
    dueSoon: sumDue(
      invoices.filter(({ payment_date }) => payment_date && payment_date >= start && payment_date <= end),
    ),
    total: sumDue(invoices),
  }));
}

type CurrencyTotals = ReturnType<typeof receivables>[number];
type TotalKey = Exclude<keyof CurrencyTotals, "currency">;

/** An amount in grosze, or a text that is shown as it is. */
export type Stat = { title: string; currency: string; tooltip: string } & ({ amount: number } | { value: string });

/** The most amounts a widget shows. */
const MAX_STATS = 12;
const TOTAL_KEYS: TotalKey[] = ["total", "overdue", "dueSoon"];

/** Picks what fits in a widget, so that no currency is left out without a word. */
export function currencyStats(
  currencies: CurrencyTotals[],
  toStat: (totals: CurrencyTotals, key: TotalKey) => Stat,
): Stat[] {
  // With many currencies only the totals fit, which is better than leaving a currency out.
  const keys = currencies.length * TOTAL_KEYS.length > MAX_STATS ? TOTAL_KEYS.slice(0, 1) : TOTAL_KEYS;
  const stats = currencies.flatMap((totals) => keys.map((key) => toStat(totals, key)));
  if (stats.length <= MAX_STATS) return stats;

  // Only totals are left here, one for each currency. The last place says which ones did not fit.
  const left = stats.slice(MAX_STATS - 1).map(({ currency }) => currency);
  return [
    ...stats.slice(0, MAX_STATS - 1),
    { title: "More Currencies", currency: "more", value: `+${left.length}`, tooltip: left.join(", ") },
  ];
}

const RECEIVABLE_TITLES = { total: "To Be Paid", overdue: "Overdue", dueSoon: "Due in 7 Days" };

/** What the receivables widget shows about unpaid invoices. */
export function receivableStats(unpaid: WidgetInvoice[], today: Date): Stat[] {
  const stats = currencyStats(receivables(unpaid, today), (totals, key) => {
    const { amount, count } = totals[key];
    const tooltip = count === 1 ? "1 invoice" : `${count} invoices`;
    return { title: RECEIVABLE_TITLES[key], currency: totals.currency, amount, tooltip };
  });

  return stats.length
    ? stats
    : [{ title: RECEIVABLE_TITLES.total, currency: DEFAULT_CURRENCY, amount: 0, tooltip: "0 invoices" }];
}

export type Amounts = "net" | "gross";

type SalesOptions = {
  today: Date;
  /** How many months to return, the current one included. */
  months: number;
  amounts: Amounts;
};

/** Sales in each currency by the month of the invoice date, in grosze. A correction changes its own month. */
export function monthlySales(invoices: WidgetInvoice[], { today, months, amounts }: SalesOptions) {
  // A final invoice has the price of the whole order, so counting its advances too would double them.
  const sold = invoices.filter(({ kind, status }) => status !== "draft" && kind !== "proforma" && kind !== "advance");

  return byCurrency(sold).flatMap(([currency, invoices]) => {
    const totals = Array<number>(months).fill(0);
    let isEmpty = true;

    for (const { invoice_date, net_price, gross_price } of invoices) {
      if (!invoice_date) continue;
      const index = months - 1 - differenceInCalendarMonths(today, parseISO(invoice_date));
      if (index < 0 || index >= months) continue;

      totals[index] += (amounts === "net" ? net_price : null) ?? gross_price ?? 0;
      isEmpty = false;
    }
    return isEmpty ? [] : [{ currency, months: totals }];
  });
}

/** Compares sales in grosze with a goal typed in the preferences. Returns null when there is no goal. */
export function goalProgress(sales: number, goalText?: string) {
  const goal = parsePrice(goalText);
  return goal ? { goal, fraction: Math.max(0, sales / goal) } : null;
}
