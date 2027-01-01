import { ApiPaths } from "@/api/helpers";
import { type EntitiesOptions, useEntities } from "@/hooks/useEntities";
import { VatRateObject } from "@/types/vat_rate";

export function useVatRates(options?: EntitiesOptions) {
  const { data, isLoading, pagination, mutate } = useEntities<VatRateObject>(ApiPaths.vat_rates, options);

  return {
    vatRatesData: data,
    vatRatesIsLoading: isLoading,
    vatRatesPagination: pagination,
    vatRatesMutate: mutate,
  };
}
