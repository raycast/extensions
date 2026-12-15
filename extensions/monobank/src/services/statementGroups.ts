import { toTransaction } from "../api/mappers";
import { Account, AccountOrJar, Transaction } from "../types";
import { ResolvedPeriod } from "../utils/statement";
import { StoredStatement, getPeriodGaps, getPeriodItems, readStoredStatement } from "./statement";

/** The transactions of one account (or jar) in the period. */
export interface AccountStatementGroup<T extends AccountOrJar = Account> {
  account: T;
  /** Transactions in the period, newest first. */
  transactions: Transaction[];
  /** Unix milliseconds of the account's last sync, or 0 when it was never synced. */
  syncedAt: number;
  /** Whether the period has transactions of this account that aren't loaded. */
  incomplete: boolean;
  /** Unix seconds: where the transactions run without gaps to the end of the period (its start when complete). */
  loadedSince: number;
}

/**
 * What the stored `statement` of `account` has for `period`. `jarTitles` are those of `getJarTitles`, and `now` is
 * unix milliseconds.
 */
export function toStatementGroup<T extends AccountOrJar>(
  account: T,
  statement: StoredStatement,
  period: ResolvedPeriod,
  jarTitles: readonly string[],
  now = Date.now(),
): AccountStatementGroup<T> {
  // A period that ends in the future (e.g. at the end of today) is checked until the last sync, like one that
  // runs until now: transactions since then are new, not missing.
  const isOngoing = period.to === undefined || period.to * 1000 >= now;
  const gaps = getPeriodGaps(statement, { from: period.from, to: isOngoing ? undefined : period.to }, now);
  return {
    account,
    transactions: getPeriodItems(statement, period).map((item) => toTransaction(item, account.currency, jarTitles)),
    syncedAt: statement.syncedAt,
    incomplete: gaps.length > 0,
    loadedSince: gaps[0] ? gaps[0].to + 1 : period.from,
  };
}

/**
 * The stored statements of `accounts` for `period`, without requesting anything: for where a request can't be
 * waited for, like a widget. "Sync Statements" and the commands keep the statements up to date.
 */
export async function readStatementGroups<T extends AccountOrJar>(
  accounts: T[],
  period: ResolvedPeriod,
  jarTitles: readonly string[],
  now = Date.now(),
): Promise<AccountStatementGroup<T>[]> {
  const statements = await Promise.all(accounts.map((account) => readStoredStatement(account.id)));
  return accounts.map((account, index) => toStatementGroup(account, statements[index], period, jarTitles, now));
}

/**
 * How up to date `groups` are: the least recent sync among the accounts that were synced (unix milliseconds, 0 when
 * none ever was), and whether any misses transactions of the period. An account never synced misses all of them,
 * so it makes the groups partial rather than hiding what the others have.
 */
export function getGroupsFreshness(groups: AccountStatementGroup<AccountOrJar>[]) {
  const synced = groups.map((group) => group.syncedAt).filter((syncedAt) => syncedAt > 0);
  return {
    syncedAt: synced.length ? Math.min(...synced) : 0,
    isPartial: groups.some((group) => group.incomplete),
  };
}
