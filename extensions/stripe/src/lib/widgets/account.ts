import type Stripe from "stripe";

export type AccountCurrencyClient = {
  accounts: { retrieveCurrent(): Promise<Pick<Stripe.Account, "default_currency">> };
};

const readDefaultCurrency = (account: Pick<Stripe.Account, "default_currency"> | undefined): string | undefined =>
  account?.default_currency?.toLowerCase() || undefined;

/**
 * The account's default currency (lower case), which leads multi-currency totals, or undefined when it can't be read
 * (a restricted key without Account read access, or any other failure: it only decides the order).
 */
export const loadDefaultCurrency = async (client: AccountCurrencyClient): Promise<string | undefined> => {
  try {
    return readDefaultCurrency(await client.accounts.retrieveCurrent());
  } catch {
    return undefined;
  }
};
