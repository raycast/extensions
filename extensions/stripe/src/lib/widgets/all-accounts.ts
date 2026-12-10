import { classifyWidgetError, type WidgetErrorKind } from "@src/lib/widgets/errors";
import { loadToday, type TodayClient } from "@src/lib/widgets/today";
import { summarizeBalance, type BalanceSource } from "@src/lib/widgets/balance";
import type { CurrencyAmount } from "@src/lib/widgets/currency";
import type { WidgetTarget } from "@src/lib/widgets/target";

/**
 * The All Accounts widget: per account, today's gross volume and the available balance. Accounts load independently
 * (`Promise.allSettled`), so one failing account shows "Error" without hiding the others.
 * No Raycast imports here, so this module is unit tested.
 */

export type AccountClient = TodayClient & { balance: { retrieve(): Promise<BalanceSource> } };

export type AccountSummaryOk = {
  ok: true;
  /** Today's gross volume per currency, largest first. */
  gross: CurrencyAmount[];
  grossTruncated: boolean;
  /** Available balance per currency, largest first. */
  available: CurrencyAmount[];
  /** Unix ms of the load this came from. Older than the card's own load when kept after a failed refresh. */
  updatedAt: number;
};
export type AccountSummaryError = { ok: false; errorKind: WidgetErrorKind };

export type AccountEntry = {
  profileId: string;
  profileName: string;
  /** The target's scope: a previous result is only reused for the same account, environment and key. */
  scope: string;
  result: AccountSummaryOk | AccountSummaryError;
  /** Kept from an earlier load because this one failed. */
  stale?: boolean;
};

/** Today's gross volume and the available balance of one account. */
export const loadAccountSummary = async (
  client: AccountClient,
  now: Date,
  timeZone?: string,
): Promise<Omit<AccountSummaryOk, "ok" | "updatedAt">> => {
  const [today, balance] = await Promise.all([loadToday(client, now, timeZone), client.balance.retrieve()]);
  return {
    gross: today.gross,
    grossTruncated: today.truncated,
    available: summarizeBalance(balance, today.defaultCurrency)
      .map((b) => ({ currency: b.currency, amount: b.available }))
      .filter((b) => b.amount !== 0),
  };
};

/**
 * Loads every target with `load` (one client per account), at most `max`. A target whose load fails gets an error
 * entry; if `previous` has a good entry for the same scope and the failure is not a key problem, that entry is kept
 * and marked stale instead.
 */
export const loadAllAccounts = async (
  targets: readonly WidgetTarget[],
  load: (target: WidgetTarget) => Promise<Omit<AccountSummaryOk, "ok" | "updatedAt">>,
  options: { now: number; previous?: readonly AccountEntry[] },
): Promise<AccountEntry[]> => {
  const settled = await Promise.allSettled(targets.map((target) => load(target)));
  return settled.map((outcome, index) => {
    const target = targets[index];
    const base = { profileId: target.profileId, profileName: target.profileName, scope: target.scope };
    if (outcome.status === "fulfilled") {
      return { ...base, result: { ok: true, ...outcome.value, updatedAt: options.now } };
    }
    return mergeFailure(base, classifyWidgetError(outcome.reason), options.previous);
  });
};

const mergeFailure = (
  base: Omit<AccountEntry, "result">,
  errorKind: WidgetErrorKind,
  previous: readonly AccountEntry[] | undefined,
): AccountEntry => {
  const earlier = previous?.find((e) => e.scope === base.scope && e.result.ok);
  if (earlier && (errorKind === "network" || errorKind === "other")) {
    return { ...base, result: earlier.result, stale: true };
  }
  return { ...base, result: { ok: false, errorKind } };
};

/** "Error" texts per kind, short enough for a stat value's title. */
export const ACCOUNT_ERROR_LABELS: Record<WidgetErrorKind, string> = {
  auth: "Key rejected",
  permission: "No read access",
  network: "Offline",
  other: "Couldn't load",
};

/**
 * Which targets to load when there are at most `maxItems` stats: all of them if they fit, else one fewer than fits, so
 * the last stat can say how many more there are.
 */
export const splitAccountTargets = <T>(targets: readonly T[], maxItems: number): { load: T[]; notLoaded: number } => {
  if (targets.length <= maxItems) return { load: [...targets], notLoaded: 0 };
  const load = targets.slice(0, Math.max(0, maxItems - 1));
  return { load, notLoaded: targets.length - load.length };
};
