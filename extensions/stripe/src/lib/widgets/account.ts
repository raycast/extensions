import type Stripe from "stripe";

/**
 * The key's own Stripe account, for its default currency. No Raycast imports here, so this module is unit tested.
 */

export type AccountCurrencyClient = {
  accounts: { retrieveCurrent(): Promise<Pick<Stripe.Account, "default_currency">> };
};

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

/** The account's default currency (lower case), or undefined. */
export const readDefaultCurrency = (
  account: Pick<Stripe.Account, "default_currency"> | undefined,
): string | undefined => account?.default_currency?.toLowerCase() || undefined;
