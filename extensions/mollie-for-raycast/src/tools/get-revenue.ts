import { formatAmount, formatTotals, methodName } from "../format";
import { listPaidSince, revenue, withMollie } from "../mollie";

type Input = {
  /** Start of the period as an ISO 8601 date or date-time, e.g. "2026-12-01". Dates are read in the user's local time. */
  from: string;
  /** End of the period (exclusive) as an ISO 8601 date or date-time. Leave empty for "until now". */
  until?: string;
};

const local = (value: string) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);

/** Gross revenue (paid payments) in a period, in total and per payment method. */
export default withMollie(async (input: Input) => {
  const from = local(input.from);
  const until = input.until ? local(input.until) : new Date();
  if (Number.isNaN(from.getTime()) || Number.isNaN(until.getTime())) {
    throw new Error("Give `from` and `until` as ISO 8601 dates, e.g. 2026-12-01");
  }
  const payments = await listPaidSince(from, 40);
  const result = revenue(payments, from, until);
  return {
    from: from.toISOString(),
    until: until.toISOString(),
    paidPayments: result.count,
    revenue: formatTotals(result.totals),
    byMethod: Object.entries(result.byMethod)
      .map(([method, m]) => ({ method: methodName(method), payments: m.count, revenue: formatTotals(m.totals) }))
      .sort((a, b) => b.payments - a.payments),
    averagePayment: Object.entries(result.totals).map(([currency, total]) =>
      formatAmount(total / result.counts[currency], currency),
    ),
  };
});
