import { ApiPaths } from "@/api/helpers";
import { apiRequest } from "@/api/request";
import type { ProductObject, ProductPayload } from "@/types/product";

export const ApiProduct = {
  create(values: ProductPayload) {
    return apiRequest<ProductObject>(ApiPaths.products, { method: "POST", body: values });
  },
  update(uuid: ProductObject["uuid"], values: ProductPayload) {
    return apiRequest(`/products/${uuid}.json`, { method: "PUT", body: values });
  },
  delete(uuid: ProductObject["uuid"]) {
    return apiRequest(`/products/${uuid}.json`, { method: "DELETE" });
  },
};
