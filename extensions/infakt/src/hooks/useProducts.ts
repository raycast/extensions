import { ApiPaths } from "@/api/helpers";
import { type EntitiesOptions, useEntities } from "@/hooks/useEntities";
import { ProductObject } from "@/types/product";

export function useProducts(options?: EntitiesOptions) {
  const { data, isLoading, pagination, mutate } = useEntities<ProductObject>(ApiPaths.products, options);

  return {
    productsData: data,
    productsIsLoading: isLoading,
    productsPagination: pagination,
    productsMutate: mutate,
  };
}
