import { formatAmount, toMajorUnits } from "@src/lib/money";
import { ACCOUNT_ERROR_LABELS, type AccountEntry } from "@src/lib/widgets/all-accounts";
import type { BalanceSummary } from "@src/lib/widgets/balance";
import { formatMoreCurrencies, summarizeCurrencies, type CurrencyAmount } from "@src/lib/widgets/currency";
import { formatCount } from "@src/lib/widgets/list";
import { formatShortDate } from "@src/lib/widgets/time";
import type { TodaySummary } from "@src/lib/widgets/today";
import { ENVIRONMENT_LABELS } from "@src/lib/widgets/target";
import type { Environment } from "@src/types";

/**
 * The text of each widget's stats, built from the cached summaries. No Raycast imports here, so this module is
 * unit tested. A widget card has no title of its own, so the first stat, the card's headline number, is titled with the
 * environment and account ("Live · Acme GmbH", environment first so a narrow card never cuts it); its tooltip says
 * what the number is.
 */

export type StatView = {
  id: string;
  title: string;
  value: string;
  /** What the value is, in full: shown on hover, before the account label. */
  detail: string;
  /** What the stat opens: a Dashboard path, or a command. */
  link?: { dashboardPath: string; title: string } | { command: string };
};

/** Longest stat value shown in full; longer amounts are shown compact ("$45.7K") with the exact one in the tooltip. */
export const MAX_FULL_STAT_LENGTH = 9;

/**
 * A stat value for an amount: exact when it is short or below 1,000 (compact would only drop decimals, e.g.
 * "CHF 129.9"), else compact with a K/M suffix.
 */
export const formatStatAmount = (amount: number, currency: string): string => {
  const full = formatAmount(amount, currency);
  if (full.length <= MAX_FULL_STAT_LENGTH || Math.abs(toMajorUnits(amount, currency)) < 1000) return full;
  return formatAmount(amount, currency, { compact: true });
};

const statTop = (totals: readonly CurrencyAmount[], empty: string) => {
  const summary = summarizeCurrencies(totals, empty);
  return { ...summary, value: totals[0] ? formatStatAmount(totals[0].amount, totals[0].currency) : empty };
};

const withMore = (title: string, more: string) => (more ? `${title} ${more}` : title);

/** Today: gross volume (largest currency), successful payments, refunded (largest currency), failed payments. */
export const todayStats = (summary: TodaySummary, label: string): StatView[] => {
  const gross = statTop(summary.gross, "0");
  const refunded = statTop(summary.refunded, "0");
  const plus = summary.truncated ? " (at least)" : "";
  return [
    {
      id: "gross",
      title: withMore(label, gross.more ? `· ${gross.more}` : ""),
      value: gross.value,
      detail: `Gross volume today (succeeded charges)${plus}: ${gross.all || "none"}`,
      link: { dashboardPath: "payments", title: "Open Payments" },
    },
    {
      id: "succeeded",
      title: "Successful",
      value: formatCount(summary.succeeded, summary.truncated),
      detail: "Successful payments today",
      link: { dashboardPath: "payments", title: "Open Payments" },
    },
    {
      id: "refunded",
      title: withMore("Refunded", refunded.more),
      value: refunded.value,
      detail: `Refunded today${plus}: ${refunded.all || "none"}`,
      link: { dashboardPath: "payments", title: "Open Payments" },
    },
    {
      id: "failed",
      title: "Failed",
      value: formatCount(summary.failed, summary.truncated),
      detail: "Failed payments today",
      link: { dashboardPath: "payments?status=failed", title: "Open Failed Payments" },
    },
  ];
};

/**
 * Balance: available in the largest currency (with the account), pending in it, the next payout, then available and
 * pending for every other currency, largest first, at most `maxItems` stats in all.
 */
export const balanceStats = (summary: BalanceSummary, label: string, maxItems: number): StatView[] => {
  const [first, ...rest] = summary.currencies;
  const stats: StatView[] = [];
  const code = (currency: string) => currency.toUpperCase();
  if (first) {
    const others = formatMoreCurrencies(summary.currencyCount - 1);
    stats.push({
      id: `available-${first.currency}`,
      title: withMore(label, others ? `· ${others}` : ""),
      value: formatStatAmount(first.available, first.currency),
      detail: `Available balance: ${formatAmount(first.available, first.currency)}`,
      link: { dashboardPath: "balance/overview", title: "Open Balance" },
    });
    stats.push({
      id: `pending-${first.currency}`,
      title: "Pending",
      value: formatStatAmount(first.pending, first.currency),
      detail: `Pending: ${formatAmount(first.pending, first.currency)}`,
      link: { dashboardPath: "balance/overview", title: "Open Balance" },
    });
  }
  const payout = summary.nextPayout;
  stats.push(
    payout
      ? {
          id: "next-payout",
          title: `Payout ${formatShortDate(payout.arrivalDate)}`,
          value: formatStatAmount(payout.amount, payout.currency),
          detail: `Next payout ${formatAmount(payout.amount, payout.currency)}, ${payout.status === "in_transit" ? "in transit" : "pending"}, arrives ${formatShortDate(payout.arrivalDate)}`,
          link: { dashboardPath: `payouts/${payout.id}`, title: "Open Payout" },
        }
      : {
          id: "next-payout",
          title: "Next Payout",
          value: "None",
          detail: "No pending or in-transit payout",
          link: { dashboardPath: "payouts", title: "Open Payouts" },
        },
  );
  for (const b of rest) {
    stats.push(
      {
        id: `available-${b.currency}`,
        title: `Available ${code(b.currency)}`,
        value: formatStatAmount(b.available, b.currency),
        detail: `Available: ${formatAmount(b.available, b.currency)}`,
        link: { dashboardPath: "balance/overview", title: "Open Balance" },
      },
      {
        id: `pending-${b.currency}`,
        title: `Pending ${code(b.currency)}`,
        value: formatStatAmount(b.pending, b.currency),
        detail: `Pending: ${formatAmount(b.pending, b.currency)}`,
        link: { dashboardPath: "balance/overview", title: "Open Balance" },
      },
    );
  }
  return stats.slice(0, maxItems);
};

/**
 * All Accounts: one stat per account. Value: the available balance (leading currency). Title: environment, account and
 * today's gross volume (leading currency, compact), in that order, so a narrow card cuts the gross volume first; the
 * tooltip has every currency of both. Failed accounts show "Error". When there are more accounts than fit, the last
 * stat says how many more there are.
 */
export const allAccountsStats = (
  entries: readonly AccountEntry[],
  environment: Environment,
  options: { maxItems: number; notLoaded: number },
): (StatView & { stale?: boolean; updatedAt?: number })[] => {
  const env = ENVIRONMENT_LABELS[environment];
  const stats = entries.map((entry): StatView & { stale?: boolean; updatedAt?: number } => {
    const name = `${env} · ${entry.profileName}`;
    if (!entry.result.ok) {
      return {
        id: entry.profileId,
        title: `${name} · ${ACCOUNT_ERROR_LABELS[entry.result.errorKind]}`,
        value: "Error",
        detail: ACCOUNT_ERROR_LABELS[entry.result.errorKind],
        link: { command: "manage-profiles" },
      };
    }
    const gross = summarizeCurrencies(entry.result.gross, "0", { compact: true });
    const available = statTop(entry.result.available, "0");
    return {
      id: entry.profileId,
      title: `${name} · ${gross.value} today`,
      value: available.value,
      updatedAt: entry.result.updatedAt,
      detail: [
        `Available: ${available.all || "none"}`,
        `Gross today: ${gross.all || "none"}${entry.result.grossTruncated ? " (at least)" : ""}`,
      ].join(" · "),
      stale: entry.stale,
      link: { dashboardPath: "payments", title: "Open Payments" },
    };
  });
  const hidden = options.notLoaded;
  if (hidden <= 0) return stats.slice(0, options.maxItems);
  return [
    ...stats.slice(0, options.maxItems - 1),
    {
      id: "more-accounts",
      title: `More ${env} Accounts`,
      value: `+${hidden}`,
      detail: `${hidden} more ${hidden === 1 ? "account" : "accounts"} not shown`,
      link: { command: "manage-profiles" },
    },
  ];
};
