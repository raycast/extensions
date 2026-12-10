import { formatAmount, toMajorUnits } from "@src/lib/money";
import { ACCOUNT_ERROR_LABELS, type AccountEntry } from "@src/lib/widgets/all-accounts";
import type { BalanceSummary } from "@src/lib/widgets/balance";
import { formatCalendarDate } from "@src/lib/widgets/payout-estimate";
import { MAX_CURRENCY_STATS } from "@src/lib/widgets/constants";
import {
  describeCurrencyOrder,
  formatMoreCurrencies,
  summarizeCurrencies,
  type CurrencyAmount,
  type CurrencyOrder,
} from "@src/lib/widgets/currency";
import { formatCount } from "@src/lib/widgets/list";
import { formatDayMonth, formatShortDate } from "@src/lib/widgets/time";
import { describeEarlierPeriod, PERIOD_LABELS, type VolumeSummary } from "@src/lib/widgets/volume";
import { ENVIRONMENT_LABELS } from "@src/lib/widgets/target";
import type { Environment } from "@src/types";

/**
 * The text of each widget's stats, built from the cached summaries. No Raycast imports here, so this module is
 * unit tested.
 *
 * Space: a stat's title gets one line of about 14 characters in a column of a medium card (Raycast lays out one stat
 * per page on the narrowest cards and up to four side by side at full width), and its value about 9 characters. So:
 *
 * - A widget card has no title of its own, so the first stat, the card's headline number, is titled with the
 *   environment and account ("Live · Acme GmbH"), environment first and account last: a cut title only ever loses the
 *   end of the account name, which the tooltip repeats.
 * - The stats after it lead with what tells them apart ("USD Gross", "EUR Available", "Payout Dec 11"), so a cut keeps
 *   the currency or date.
 * - Long amounts are compact ("$45.7K", see {@link formatStatAmount}); the exact amount and everything secondary
 *   (status, weekday, how currencies are ordered) is in the tooltip.
 *
 * Amounts in different currencies are never added or ranked: each of the first {@link MAX_CURRENCY_STATS} currencies
 * gets a stat of its own, and the rest one "Currencies" stat ("2 More"). Narrow cards show only the first four stats,
 * so the most important come first. Values that are lower bounds (a list hit its page cap) end in "+"; exact counts
 * never do.
 */

export type StatView = {
  id: string;
  title: string;
  value: string;
  /** What the value is, in full: shown on hover, before the account label. */
  detail: string;
  /** What the stat opens: a Dashboard path, or a command. */
  link?: { dashboardPath: string; title: string } | { command: string };
  /** Out of date regardless of when it was loaded (e.g. yesterday's numbers). */
  stale?: boolean;
};

/** The account a card shows, for titles. */
export type StatAccount = { environment: Environment; profileName: string };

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

/** "+" for a lower bound. */
const plus = (truncated: boolean) => (truncated ? "+" : "");

/**
 * "Live · Acme GmbH", or "Live · Yesterday · Acme GmbH" with a `note`: environment first, the account last (the part a
 * narrow card may cut).
 */
export const formatHeadlineTitle = (account: StatAccount, note?: string): string =>
  [ENVIRONMENT_LABELS[account.environment], note, account.profileName].filter(Boolean).join(" · ");

const code = (currency: string) => currency.toUpperCase();

/** "2 More": the value of the stat that sums up currencies without a stat of their own (an exact count, so no "+"). */
const formatMore = (count: number) => `${count} More`;

/**
 * Stats for per-currency totals: one per currency for the first {@link MAX_CURRENCY_STATS} (all of them if only one
 * more would follow), then "Currencies" with how many more there are ("2 More"); the first is titled with the account.
 * No totals: one stat with `empty`.
 */
const currencyStats = (options: {
  id: string;
  /** "Gross", "Available": titles read "USD Gross", currency first so a cut title keeps it. */
  noun: string;
  /** Appended to every title but the first, e.g. "Yesterday". */
  suffix?: string;
  /** In the first title, between environment and account, e.g. "This Week" (default: `suffix`). */
  note?: string;
  account: StatAccount;
  totals: readonly CurrencyAmount[];
  truncated: boolean;
  /** "Gross volume this week (captured payments)": the tooltip says what the headline is, its title doesn't. */
  description: string;
  orderNote: string;
  link: StatView["link"];
  empty: string;
}): StatView[] => {
  const { id, noun, suffix, note = suffix, account, totals, truncated, description, orderNote, link, empty } = options;
  const title = (what: string, first: boolean) =>
    first ? formatHeadlineTitle(account, note) : suffix ? `${what} ${suffix}` : what;
  const exact = (t: CurrencyAmount) => `${formatAmount(t.amount, t.currency)}${plus(truncated)}`;
  const atLeast = truncated ? " (at least)" : "";
  if (totals.length === 0) {
    return [{ id, title: title(noun, true), value: empty, detail: `${description}: none`, link }];
  }
  const own = totals.length <= MAX_CURRENCY_STATS + 1 ? totals : totals.slice(0, MAX_CURRENCY_STATS);
  const others = totals.slice(own.length);
  const stats = own.map((t, index): StatView => ({
    id: `${id}-${t.currency}`,
    title: title(`${code(t.currency)} ${noun}`, index === 0),
    value: `${formatStatAmount(t.amount, t.currency)}${plus(truncated)}`,
    detail: [`${description}${atLeast}: ${exact(t)}`, index === 0 ? orderNote : ""].filter(Boolean).join(" · "),
    link,
  }));
  if (others.length > 0) {
    stats.push({
      id: `${id}-other`,
      title: title("Currencies", false),
      value: formatMore(others.length),
      detail: `${description}${atLeast}: ${others.map(exact).join(" · ")}`,
      link,
    });
  }
  return stats;
};

/**
 * Volume: gross volume per currency (see {@link currencyStats}), successful payments, failed payments, refunded, for the
 * summary's period. The headline names the period between environment and account ("Live · Week · Acme GmbH"), so a
 * cut title loses only the end of the account name.
 * `earlierPeriod` ("Yesterday", "Last Week") marks numbers kept from an earlier period because no refresh has succeeded
 * since it changed: every title says which period they are for, and every stat is stale.
 */
export const volumeStats = (summary: VolumeSummary, account: StatAccount, earlierPeriod?: string): StatView[] => {
  const labels = PERIOD_LABELS[summary.period];
  const day = earlierPeriod ?? labels.phrase;
  // Titles name the period before ("Yesterday") or just "Earlier" ("Week of Mon 23 Nov" doesn't fit); tooltips say which.
  const suffix = earlierPeriod && (earlierPeriod === labels.previous ? earlierPeriod : "Earlier");
  const named = (title: string) => (suffix ? `${title} ${suffix}` : title);
  const note = earlierPeriod ? `${earlierPeriod}'s numbers: ${labels.phrase}'s haven't loaded yet` : "";
  const withNote = (stat: StatView): StatView =>
    earlierPeriod ? { ...stat, detail: `${note} · ${stat.detail}`, stale: true } : stat;
  const payments = { dashboardPath: "payments", title: "Open Payments" };

  const refunded = summarizeCurrencies(summary.refunded, "0");
  const firstRefund = summary.refunded[0];
  const refundsPlus = plus(summary.refundsTruncated);
  const stats: StatView[] = [
    ...currencyStats({
      id: "gross",
      noun: "Gross",
      suffix,
      note: suffix || labels.title,
      account,
      totals: summary.gross,
      truncated: summary.chargesTruncated,
      description: `Gross volume ${day} (captured payments)`,
      orderNote: describeCurrencyOrder(
        summary.gross.map((g) => g.currency),
        summary.defaultCurrency,
        "count",
      ),
      link: payments,
      empty: "0",
    }),
    {
      id: "succeeded",
      title: named("Successful"),
      value: formatCount(summary.succeeded, summary.chargesTruncated),
      detail: `Successful payments ${day}`,
      link: payments,
    },
    {
      id: "failed",
      title: named("Failed"),
      value: formatCount(summary.failed, summary.chargesTruncated),
      detail: `Failed payments ${day}`,
      link: { dashboardPath: "payments?status=failed", title: "Open Failed Payments" },
    },
    {
      id: "refunded",
      // The value shows the first currency; "(+2)" says there are more, listed in the tooltip.
      title: named(refunded.more ? `Refunded (+${summary.refunded.length - 1})` : "Refunded"),
      value: firstRefund ? `${formatStatAmount(firstRefund.amount, firstRefund.currency)}${refundsPlus}` : "0",
      detail: `Refunded ${day}${summary.refundsTruncated ? " (at least)" : ""}: ${refunded.all || "none"}`,
      link: payments,
    },
  ];
  return stats.map(withNote);
};

const ESTIMATE_NOTE = "Estimated from the payout schedule and balance; Stripe may differ";

/**
 * The payout stats of the Balance card: the next created payout (pending or in transit, "Payout Dec 11"); else the
 * expected automatic payout per currency ("Payout ~Jan 4") (at most {@link MAX_CURRENCY_STATS}, further currencies in the last one's tooltip), "Manual"
 * for manual payouts, "None" when the schedule has nothing to pay out, or "Unknown" when the schedule couldn't be read.
 */
const payoutStats = (summary: BalanceSummary): StatView[] => {
  const payouts = { dashboardPath: "payouts", title: "Open Payouts" };
  const payout = summary.nextPayout;
  if (payout) {
    return [
      {
        id: "next-payout",
        title: `Payout ${formatDayMonth(payout.arrivalDate)}`,
        value: formatStatAmount(payout.amount, payout.currency),
        detail: `Next payout ${formatAmount(payout.amount, payout.currency)}, ${payout.status === "in_transit" ? "in transit" : "pending"}, arrives ${formatShortDate(payout.arrivalDate)}`,
        link: { dashboardPath: `payouts/${payout.id}`, title: "Open Payout" },
      },
    ];
  }
  const estimate = summary.payoutEstimate;
  const none = (value: string, detail: string): StatView[] => [
    { id: "next-payout", title: "Next Payout", value, detail, link: payouts },
  ];
  if (estimate?.kind === "manual") {
    return none("Manual", "Manual payouts: Stripe pays out only when you create a payout");
  }
  if (estimate?.kind !== "scheduled") {
    return none(
      "Unknown",
      "Payout schedule unavailable: no pending or in-transit payout, and the schedule couldn't be read",
    );
  }
  const date = formatCalendarDate(estimate.date);
  if (estimate.amounts.length === 0) {
    return none("None", `No payout scheduled: nothing expected to be available by ${date}`);
  }
  const suffix = plus(estimate.truncated);
  const atLeast = estimate.truncated ? " (at least: more incoming transactions than could be read)" : "";
  const exact = (a: CurrencyAmount) => `${formatAmount(a.amount, a.currency)}${suffix}`;
  const own =
    estimate.amounts.length <= MAX_CURRENCY_STATS + 1
      ? estimate.amounts
      : estimate.amounts.slice(0, MAX_CURRENCY_STATS);
  const others = estimate.amounts.slice(own.length);
  return own.map((a, index) => ({
    id: index === 0 ? "next-payout" : `next-payout-${a.currency}`,
    // "~": expected, not yet created by Stripe; the tooltip says it is an estimate.
    title: `Payout ~${date}`,
    value: `${formatStatAmount(a.amount, a.currency)}${suffix}`,
    detail: [
      `Expected payout ${date}: ${exact(a)}${atLeast}`,
      index === own.length - 1 && others.length > 0 ? `Also expected: ${others.map(exact).join(" · ")}` : "",
      ESTIMATE_NOTE,
    ]
      .filter(Boolean)
      .join(" · "),
    link: payouts,
  }));
};

/**
 * Balance: available per currency (see {@link currencyStats}), the next payout (or the expected one, see
 * {@link payoutStats}), then incoming per currency (Stripe's `pending` balance, "Incoming" in the Dashboard), then
 * available and incoming of the currencies summed up in "Currencies", at most `maxItems` stats in all.
 */
export const balanceStats = (summary: BalanceSummary, account: StatAccount, maxItems: number): StatView[] => {
  const balance = { dashboardPath: "balance/overview", title: "Open Balance" };
  const order: CurrencyOrder = "code";
  const available = currencyStats({
    id: "available",
    noun: "Available",
    account,
    totals: summary.currencies.map((b) => ({ currency: b.currency, amount: b.available })),
    truncated: false,
    description: "Available balance",
    orderNote: describeCurrencyOrder(
      summary.currencies.map((b) => b.currency),
      summary.defaultCurrency,
      order,
    ),
    link: balance,
    empty: "None",
  });
  const hiddenCount = summary.currencyCount - summary.currencies.length;
  if (hiddenCount > 0) {
    const other = available.find((s) => s.id === "available-other");
    const more = formatMoreCurrencies(hiddenCount);
    if (other) {
      other.value = formatMore(summary.currencyCount - (available.length - 1));
      other.detail = `${other.detail} · ${more} not shown`;
    }
  }
  const withOwnStat = new Set(available.map((s) => s.id.replace(/^available-/, "")));

  const stats: StatView[] = [...available, ...payoutStats(summary)];
  const incoming = (b: BalanceSummary["currencies"][number]): StatView => ({
    id: `incoming-${b.currency}`,
    title: `${code(b.currency)} Incoming`,
    value: formatStatAmount(b.pending, b.currency),
    detail: `Incoming: ${formatAmount(b.pending, b.currency)}, not yet available for payout`,
    link: balance,
  });
  const own = summary.currencies.filter((b) => withOwnStat.has(b.currency));
  const rest = summary.currencies.filter((b) => !withOwnStat.has(b.currency));
  stats.push(...own.map(incoming));
  for (const b of rest) {
    stats.push(
      {
        id: `available-${b.currency}`,
        title: `${code(b.currency)} Available`,
        value: formatStatAmount(b.available, b.currency),
        detail: `Available: ${formatAmount(b.available, b.currency)}`,
        link: balance,
      },
      incoming(b),
    );
  }
  return stats.slice(0, maxItems);
};

/** A stat of the All Accounts card, with the account it belongs to (none for the summary). */
export type AccountStat = StatView & { updatedAt?: number; profileId?: string };

/** "1 Error", "2 Errors". */
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * All Accounts. Accounts that failed come first ("Error", titled with the account; the reason is in the tooltip), then
 * the others in their stored order. Each account gets two stats when they all fit in `maxItems`:
 *
 * - its available balance in its leading currency, titled with the account only ("Acme GmbH");
 * - the period's gross volume in its leading currency, titled with the period, then the account ("Today · Acme GmbH",
 *   "Last Week · Acme GmbH" when no refresh has succeeded since the period changed: stale).
 *
 * With more accounts than that, each gets one stat, its balance, and the gross volume is in its tooltip. Tooltips list
 * every currency of both. The environment is named once, in the first stat: the summary, or else the first account
 * ("Live · Acme GmbH"); it is the same for every account of the card.
 *
 * A summary stat comes first whenever something would otherwise go unseen on a narrow card (four stats): an error,
 * profiles without a key for this environment, accounts not loaded, or more accounts than fit.
 */
export const allAccountsStats = (
  entries: readonly AccountEntry[],
  environment: Environment,
  options: {
    maxItems: number;
    notLoaded: number;
    withoutKey: number;
    narrowItems?: number;
    /** Unix ms, to tell gross volume of an earlier period. */
    now?: number;
    timeZone?: string;
  },
): AccountStat[] => {
  const { maxItems, notLoaded, withoutKey, narrowItems = 4, now = Date.now(), timeZone } = options;
  const env = ENVIRONMENT_LABELS[environment];
  const errors = entries.filter((e) => !e.result.ok).length;
  const ok = entries.length - errors;
  const total = entries.length + notLoaded;
  const pairStats = errors + 2 * ok;
  const needsSummary = errors > 0 || withoutKey > 0 || notLoaded > 0 || pairStats > narrowItems;
  const slots = maxItems - (needsSummary ? 1 : 0);
  const paired = pairStats <= slots;

  const ordered = [...entries.filter((e) => !e.result.ok), ...entries.filter((e) => e.result.ok)];
  const stats = ordered.flatMap((entry, index): AccountStat[] => {
    // The environment heads the card: in the summary if there is one, else in the first account's title.
    const name = index === 0 && !needsSummary ? `${env} · ${entry.profileName}` : entry.profileName;
    const base = { profileId: entry.profileId };
    if (!entry.result.ok) {
      const reason = ACCOUNT_ERROR_LABELS[entry.result.errorKind];
      return [
        {
          ...base,
          id: entry.profileId,
          title: name,
          value: "Error",
          detail: `${reason}: open Manage Stripe Accounts`,
          link: { command: "manage-profiles" },
        },
      ];
    }
    const { gross: grossTotals, available: availableTotals, grossTruncated, period } = entry.result;
    const labels = PERIOD_LABELS[period];
    const earlier = describeEarlierPeriod(entry.result, now, { timeZone });
    // "today", "this week"; "last week" for the one before, "Week of Mon 23 Nov" before that.
    const phrase = earlier ? (earlier === labels.previous ? earlier.toLowerCase() : earlier) : labels.phrase;
    const gross = summarizeCurrencies(grossTotals, "0");
    const available = summarizeCurrencies(availableTotals, "0");
    const firstAvailable = availableTotals[0];
    const firstGross = grossTotals[0];
    const grossValue = firstGross
      ? `${formatStatAmount(firstGross.amount, firstGross.currency)}${plus(grossTruncated)}`
      : "0";
    const currencies = new Set([...availableTotals, ...grossTotals].map((t) => t.currency));
    const availableText = `Available: ${available.all || "none"}`;
    const grossText = `Gross ${phrase}: ${gross.all || "none"}${grossTruncated ? " (at least)" : ""}`;
    const notes = [
      ...(earlier ? [`${labels.phrase[0].toUpperCase()}${labels.phrase.slice(1)}'s numbers haven't loaded yet`] : []),
      ...(currencies.size > 1 ? [`${currencies.size} currencies, not converted`] : []),
    ];
    const shared = { ...base, updatedAt: entry.result.updatedAt, stale: entry.stale };
    const payments = { dashboardPath: "payments", title: "Open Payments" };
    const balance: AccountStat = {
      ...shared,
      id: entry.profileId,
      title: name,
      value: firstAvailable ? formatStatAmount(firstAvailable.amount, firstAvailable.currency) : "0",
      // Without a stat of its own, the gross volume is in the balance's tooltip, and so is its staleness.
      detail: [availableText, ...(paired ? [] : [grossText]), ...notes].join(" · "),
      stale: entry.stale || (!paired && !!earlier),
      link: { dashboardPath: "balance/overview", title: "Open Balance" },
    };
    if (!paired) return [balance];
    const volume: AccountStat = {
      ...shared,
      id: `${entry.profileId}:gross`,
      // Period first: a cut title loses the end of the account name, never the period.
      title: `${earlier === labels.previous ? earlier : earlier ? "Earlier" : labels.title} · ${entry.profileName}`,
      value: grossValue,
      detail: [grossText, ...notes].join(" · "),
      stale: entry.stale || !!earlier,
      link: payments,
    };
    return [balance, volume];
  });

  if (!needsSummary) return stats.slice(0, maxItems);

  const parts = [
    ...(errors > 0 ? [plural(errors, "Error")] : []),
    ...(notLoaded > 0 ? [`${notLoaded} Not Shown`] : []),
    ...(withoutKey > 0 ? [`${withoutKey} No Key`] : []),
  ];
  const summary: AccountStat = {
    id: "summary",
    // "Live · 1 Error · 1 No Key": the environment, then what needs a look, most important first.
    title: parts.length > 0 ? [env, ...parts].join(" · ") : `${env} Accounts`,
    value: ok === total + withoutKey ? String(ok) : `${ok} of ${total + withoutKey}`,
    detail: [
      `${ok} of ${plural(total + withoutKey, "account")} loaded`,
      ...(errors > 0 ? [`${plural(errors, "account")} couldn't load`] : []),
      ...(notLoaded > 0 ? [`${notLoaded} not loaded (the card loads ${maxItems - 1} at most)`] : []),
      ...(withoutKey > 0 ? [`${plural(withoutKey, "account")} without a ${env} key`] : []),
      ...(paired ? [] : ["Gross volume is in each account's tooltip"]),
    ].join(" · "),
    link: { command: "manage-profiles" },
  };
  return [summary, ...stats].slice(0, maxItems);
};
