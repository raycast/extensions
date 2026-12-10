import { formatAmount } from "@src/lib/money";
import { humanize } from "@src/lib/mappers/shared";

/** Funds in one currency. `Stripe.Balance.Available`, `.Pending` and `.ConnectReserved` all satisfy it. */
export type BalanceFundsSource = {
  amount: number;
  currency: string;
  source_types?: { bank_account?: number; card?: number; fpx?: number };
};

/** The fields of a `Stripe.Balance` the Balance view reads. Any `Stripe.Balance` satisfies it. */
export type BalanceSource = {
  available: BalanceFundsSource[];
  pending: BalanceFundsSource[];
  connect_reserved?: BalanceFundsSource[];
};

export type BalanceKind = "available" | "pending" | "connect_reserved";

export type BalanceFundsViewModel = {
  key: string;
  /** Lower-case ISO code, as Stripe and dashboard URLs use it. */
  currency: string;
  currencyLabel: string;
  /** The section it is in ("Available", "Incoming", "Connect Reserved"), for the detail panel and search. */
  kindLabel: string;
  amount: string;
  sourceTypes: Array<{ label: string; amount: string }>;
};

export type BalanceSection = { kind: BalanceKind; title: string; funds: BalanceFundsViewModel[] };

const toFundsViewModel = (kind: BalanceKind, kindLabel: string, funds: BalanceFundsSource): BalanceFundsViewModel => {
  const currency = funds.currency.toLowerCase();
  const sourceTypes = Object.entries(funds.source_types ?? {}).flatMap(([type, amount]) =>
    typeof amount === "number" ? [{ label: humanize(type), amount: formatAmount(amount, currency) }] : [],
  );
  return {
    key: `${kind}-${currency}`,
    currency,
    currencyLabel: currency.toUpperCase(),
    kindLabel,
    amount: formatAmount(funds.amount, currency),
    sourceTypes,
  };
};

const SECTIONS: Array<{ kind: BalanceKind; title: string }> = [
  { kind: "available", title: "Available" },
  { kind: "pending", title: "Incoming" },
  { kind: "connect_reserved", title: "Connect Reserved" },
];

/**
 * Non-empty balance sections (Available, Incoming, Connect Reserved), one item per currency. "Incoming" is Stripe's
 * `pending` balance, named as in the Stripe Dashboard.
 */
export const toBalanceSections = (balance: BalanceSource): BalanceSection[] =>
  SECTIONS.map(({ kind, title }) => ({
    kind,
    title,
    funds: (balance[kind] ?? []).map((funds) => toFundsViewModel(kind, title, funds)),
  })).filter((section) => section.funds.length > 0);
