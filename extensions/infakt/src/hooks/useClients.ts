import { ApiPaths } from "@/api/helpers";
import { type EntitiesOptions, useEntities } from "@/hooks/useEntities";
import { ClientObject } from "@/types/client";

export function useClients(options?: EntitiesOptions) {
  const { data, isLoading, pagination, mutate } = useEntities<ClientObject>(ApiPaths.clients, options);

  return {
    clientsData: data,
    clientsIsLoading: isLoading,
    clientsPagination: pagination,
    clientsMutate: mutate,
  };
}
