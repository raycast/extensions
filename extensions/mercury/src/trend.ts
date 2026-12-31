import type { Transaction } from "./mercury";
import type { TreasuryTransaction } from "./treasury";

export const DAY_MS = 24 * 60 * 60_000;

/** The last `count` days as YYYY-MM-DD, ending today. Mercury's statements close on UTC days, so these are UTC too. */
export function recentDays(count: number, now = new Date()): string[] {
  return Array.from({ length: count }, (_, i) =>
    new Date(now.getTime() - (count - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
}

/** Rounded to cents. Adding 0 turns -0 into 0. */
const cents = (amount: number) => Math.round(amount * 100) / 100 + 0;

/**
 * A bank account's balance at the end of each day. Mercury only reports the balance now, so this
 * starts there and undoes every transaction posted after the day. A transaction that failed or is
 * still pending has no posted date and never moved the balance.
 *
 * Undefined when something posted while the balance was being read: whether the balance includes it
 * can't be known, and guessing wrong would shift every earlier day.
 */
export function bankClosings(
  account: { id: string; currentBalance: number },
  transactions: Pick<Transaction, "accountId" | "amount" | "postedAt">[],
  days: string[],
  /** When the request for `currentBalance` started, and when the answer arrived. */
  read: { start: string; end: string },
): number[] | undefined {
  const [start, end] = [Date.parse(read.start), Date.parse(read.end)];
  const posted = transactions.filter(
    (transaction) =>
      transaction.accountId === account.id && transaction.postedAt && Date.parse(transaction.postedAt) <= start,
  );
  const isAmbiguous = transactions.some((transaction) => {
    const postedAt = transaction.postedAt ? Date.parse(transaction.postedAt) : 0;
    return transaction.accountId === account.id && postedAt > start && postedAt <= end;
  });
  if (isAmbiguous) return undefined;
  return days.map((day) =>
    cents(
      posted.reduce(
        (balance, transaction) =>
          new Date(transaction.postedAt!).toISOString().slice(0, 10) > day ? balance - transaction.amount : balance,
        account.currentBalance,
      ),
    ),
  );
}

/** Treasury's balance at the end of each day. Its entries arrive newest first and carry the balance after each one. */
export function treasuryClosings(
  entries: Pick<TreasuryTransaction, "canonicalDay" | "balance">[],
  days: string[],
): number[] {
  return days.map((day) => entries.find((entry) => entry.canonicalDay.slice(0, 10) <= day)?.balance ?? 0);
}

/** Daily closing balances by account ID. Missing for an account whose history isn't known. */
export type Closings = Record<string, number[] | undefined>;

/** The daily total of several accounts, ending with today's live balances. Undefined if any account has no history. */
export function totalSeries(accounts: { id: string; balance: number }[], closings: Closings): number[] | undefined {
  const histories = accounts.map((account) => closings[account.id]);
  if (histories.length === 0 || !histories.every((history) => history !== undefined)) return undefined;
  const past = histories[0].map((_, day) => cents(histories.reduce((sum, history) => sum + history[day], 0)));
  return [...past.slice(0, -1), cents(accounts.reduce((sum, account) => sum + account.balance, 0))];
}

/** The change from the first day to the last, as a percentage. Undefined when it started at zero or below. */
export function percentChange(series: number[]): number | undefined {
  const [first, last] = [series[0], series.at(-1)];
  return first > 0 && last !== undefined ? ((last - first) / first) * 100 : undefined;
}
