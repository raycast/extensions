import { classifyWidgetError, type WidgetErrorKind } from "@src/lib/widgets/errors";
import { loadGrossVolume, type GrossVolumeClient, type VolumeLoadOptions } from "@src/lib/widgets/volume";
import { summarizeBalance, type BalanceSource } from "@src/lib/widgets/balance";
import type { CurrencyAmount } from "@src/lib/widgets/currency";
import { hasFields, isArrayOf, isCurrencyAmount } from "@src/lib/widgets/scoped-cache";
import type { WidgetTarget } from "@src/lib/widgets/target";
import { WIDGET_PERIODS, type WidgetPeriod } from "@src/lib/widgets/time";

/**
 * The All Accounts widget: per account, the period's gross volume (today, this week or this month) and the available
 * balance. Accounts load independently
 * (`Promise.allSettled`), so one failing account shows "Error" without hiding the others. Only what the card shows is
 * read: charges, the default currency and the balance (no refunds).
 */

export type AccountClient = GrossVolumeClient & { balance: { retrieve(): Promise<BalanceSource> } };

export type AccountSummaryOk = {
  ok: true;
  /** The period's gross volume per currency: default currency first, then most payments first. */
  gross: CurrencyAmount[];
  grossTruncated: boolean;
  /** The period the gross volume is for, and its start (unix seconds). */
  period: WidgetPeriod;
  since: number;
  /** Available balance per currency (non-zero): default currency first, then by currency code. */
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

/** The period's gross volume and the available balance of one account. */
export const loadAccountSummary = async (
  client: AccountClient,
  now: Date,
  period: WidgetPeriod,
  options: VolumeLoadOptions = {},
): Promise<Omit<AccountSummaryOk, "ok" | "updatedAt">> => {
  const [volume, balance] = await Promise.all([
    loadGrossVolume(client, now, period, options),
    client.balance.retrieve(),
  ]);
  return {
    gross: volume.gross.map(({ currency, amount }) => ({ currency, amount })),
    grossTruncated: volume.chargesTruncated,
    period: volume.period,
    since: volume.since,
    available: summarizeBalance(balance, volume.defaultCurrency)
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

/** Which targets to load: the first `max`; the rest are only counted (the summary stat says how many). */
export const splitAccountTargets = <T>(targets: readonly T[], max: number): { load: T[]; notLoaded: number } => {
  const load = targets.slice(0, Math.max(0, max));
  return { load, notLoaded: targets.length - load.length };
};

const isTotals = isArrayOf(isCurrencyAmount);

/** Minimal shape check for cached {@link AccountEntry} lists. */
export const isAccountEntries = isArrayOf<AccountEntry>((entry) => {
  if (!hasFields(entry, { profileId: "string", profileName: "string", scope: "string", result: "object" })) {
    return false;
  }
  const result = (entry as AccountEntry).result;
  if (!result.ok) return typeof result.errorKind === "string";
  return (
    isTotals(result.gross) &&
    isTotals(result.available) &&
    typeof result.grossTruncated === "boolean" &&
    WIDGET_PERIODS.includes(result.period) &&
    typeof result.since === "number" &&
    typeof result.updatedAt === "number"
  );
});
