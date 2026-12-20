import { formatAmount } from "../format";
import { Amount, Balance, list, mollie, withMollie } from "../mollie";

type Settlement = { reference: string | null; status: string; amount: Amount; settledAt: string | null };

/** Current balances, the payout that's still collecting, and the latest payouts. */
export default withMollie(async () => {
  const [{ items: balances }, open, { items: settlements }] = await Promise.all([
    list<Balance>("/balances"),
    mollie<Settlement>("/settlements/open").catch(() => undefined),
    list<Settlement>("/settlements", { limit: "5" }),
  ]);
  return {
    balances: balances
      .filter((b) => b.status === "active")
      .map((b) => ({
        currency: b.currency,
        available: formatAmount(b.availableAmount),
        pending: formatAmount(b.pendingAmount),
        payoutSchedule: b.transferFrequency,
      })),
    nextPayout: open && formatAmount(open.amount),
    latestPayouts: settlements
      .filter((s) => s.status !== "open")
      .map((s) => ({
        amount: formatAmount(s.amount),
        status: s.status,
        settledAt: s.settledAt,
        reference: s.reference,
      })),
  };
});
