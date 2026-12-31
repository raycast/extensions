import { useCachedPromise } from "@raycast/utils";

import { apiRequest } from "@/api/request";
import { ClientObject } from "@/types/client";

const fetchClient = (clientId?: ClientObject["id"] | null) => apiRequest<ClientObject>(`/clients/${clientId}.json`);

export function useClient(clientId?: ClientObject["id"] | null) {
  const { data, isLoading } = useCachedPromise(fetchClient, [clientId], { execute: !!clientId });

  return {
    clientData: data,
    clientIsLoading: isLoading,
  };
}
