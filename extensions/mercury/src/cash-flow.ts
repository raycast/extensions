import type { Transaction } from "./mercury";

const PERIOD_MONTHS = { month: 1, quarter: 3, year: 12 };

/**
 * The first day of a period counted back from `now`, as YYYY-MM-DD in local time. The day is
 * clamped to the target month's last, so a month before March 31 is February 28, not March 3.
 */
export function periodStart(period: keyof typeof PERIOD_MONTHS, now = new Date()): string {
  const start = new Date(now.getFullYear(), now.getMonth() - PERIOD_MONTHS[period], 1);
  const lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  start.setDate(Math.min(now.getDate(), lastDay));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
}

/** Moves between the user's own accounts: one leg out, one leg in, and no money earned or spent. */
const OWN_TRANSFERS = new Set(["internalTransfer", "treasuryTransfer"]);

/**
 * The transactions that count as cash flow, and how many were left out and why. Failed, canceled,
 * blocked, and reversed payments never left (or came back), and a failed payment is often followed
 * by a retry that succeeds, so counting both would double it.
 */
export function cashFlowTransactions<T extends Pick<Transaction, "status" | "kind">>(transactions: T[]) {
  const moved = transactions.filter(({ status }) => status === "sent" || status === "pending");
  const counted = moved.filter(({ kind }) => !OWN_TRANSFERS.has(kind));
  return {
    counted,
    excluded: {
      notCompleted: transactions.length - moved.length,
      ownAccountTransfers: moved.length - counted.length,
    },
    pendingCount: counted.filter(({ status }) => status === "pending").length,
  };
}
