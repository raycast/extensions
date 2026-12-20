import { formatAmount, methodName, payer } from "../format";
import { listAll, Payment, withMollie } from "../mollie";

type Input = {
  /** Text to match against description, payer name, payment ID or amount. Leave empty to get the latest payments. */
  query?: string;
  /** Only payments with this status: open, pending, authorized, paid, canceled, expired or failed. */
  status?: string;
  /** How many payments to return, 1 to 50. Defaults to 10. */
  limit?: number;
};

/** Searches the most recent 500 payments, newest first. */
export default withMollie(async (input: Input) => {
  const payments = await listAll<Payment>("/payments", 2);
  const query = input.query?.toLowerCase().trim();
  return payments
    .filter((p) => !input.status || p.status === input.status)
    .filter(
      (p) =>
        !query ||
        [p.description, payer(p), p.id, p.amount.value, formatAmount(p.amount)].some((v) =>
          v?.toLowerCase().includes(query),
        ),
    )
    .slice(0, Math.min(Math.max(input.limit ?? 10, 1), 50))
    .map((p) => ({
      id: p.id,
      description: p.description,
      amount: formatAmount(p.amount),
      refunded: p.amountRefunded && Number(p.amountRefunded.value) > 0 ? formatAmount(p.amountRefunded) : undefined,
      status: p.status,
      method: methodName(p.method),
      paidBy: payer(p),
      createdAt: p.createdAt,
      paidAt: p.paidAt,
      dashboardUrl: p._links.dashboard.href,
    }));
});
