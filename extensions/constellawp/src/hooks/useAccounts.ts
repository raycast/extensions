import { environment } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import {
  getDefaultAccountId,
  loadAccounts,
  needsCheck,
  pickDefaultAccount,
  refreshAccount,
  type Account,
} from "../accounts";
import { preferenceToken } from "../auth";

export interface UseAccounts {
  accounts: Account[];
  /** The account this command shows, or undefined when none is configured. */
  account: Account | undefined;
  isLoading: boolean;
  select: (accountId: string) => void;
  reload: () => void;
}

/**
 * The accounts, and the one this command is showing.
 *
 * The choice made in a command's dropdown belongs to that command (its cache
 * namespace): two open commands never change each other's account, and the
 * default chosen in Manage Accounts is only where a command starts.
 */
export function useAccounts(): UseAccounts {
  const token = preferenceToken();

  // usePromise, not useCachedPromise: accounts hold tokens. LocalStorage,
  // where they live, is encrypted; Raycast's cache is not said to be.
  const { data, isLoading, revalidate } = usePromise(
    async (preference: string | undefined) => ({
      accounts: await loadAccounts(preference),
      defaultId: await getDefaultAccountId(),
    }),
    [token],
  );

  const [selectedId, setSelectedId] = useCachedState<string | undefined>("selected-account", undefined, {
    cacheNamespace: environment.entryPointName,
  });

  const accounts = data?.accounts ?? [];
  const account =
    accounts.find((candidate) => candidate.id === selectedId) ?? pickDefaultAccount(accounts, data?.defaultId);

  // The preference account has no name until /me answers once; abilities are
  // read again twice a day, so a token made with more access shows its actions.
  const askedFor = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!account || !needsCheck(account) || account.problem || askedFor.current === account.id) return;
    askedFor.current = account.id;
    // A refused token is flagged by refreshAccount; the list shows it either way.
    refreshAccount(account)
      .catch(() => undefined)
      .finally(() => revalidate());
  }, [account, revalidate]);

  return {
    accounts,
    account,
    isLoading,
    select: (accountId) => setSelectedId(accountId),
    reload: revalidate,
  };
}
