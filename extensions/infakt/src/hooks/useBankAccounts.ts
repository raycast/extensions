import { ApiPaths } from "@/api/helpers";
import { type EntitiesOptions, useEntities } from "@/hooks/useEntities";
import { BankAccountObject } from "@/types/bank_account";

export function useBankAccounts(options?: EntitiesOptions) {
  const { data, isLoading, pagination, mutate } = useEntities<BankAccountObject>(ApiPaths.bank_accounts, options);

  return {
    bankAccountsData: data,
    bankAccountsIsLoading: isLoading,
    bankAccountsPagination: pagination,
    bankAccountsMutate: mutate,
  };
}
