import { ApiPaths } from "@/api/helpers";
import { type EntitiesOptions, useEntities } from "@/hooks/useEntities";
import { CostObject } from "@/types/cost";

export function useCosts(options?: EntitiesOptions<CostObject>) {
  const { data, error, isLoading, pagination, mutate, revalidate } = useEntities<CostObject>(ApiPaths.costs, options);

  return {
    costsData: data,
    costsIsLoading: isLoading,
    costsPagination: pagination,
    costsMutate: mutate,
    costsError: error,
    reloadCosts: revalidate,
  };
}
