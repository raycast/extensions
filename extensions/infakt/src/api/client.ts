import { ApiPaths } from "@/api/helpers";
import { apiRequest } from "@/api/request";
import type { ClientObject, ClientPayload } from "@/types/client";

export const ApiClient = {
  create(values: ClientPayload) {
    return apiRequest<ClientObject>(ApiPaths.clients, { method: "POST", body: values });
  },
  /** Changes only the given fields. */
  update(id: ClientObject["id"], values: ClientPayload) {
    return apiRequest<ClientObject>(`/clients/${id}.json`, { method: "PUT", body: values });
  },
  delete(id: ClientObject["id"]) {
    return apiRequest<void>(`/clients/${id}.json`, { method: "DELETE" });
  },
};
