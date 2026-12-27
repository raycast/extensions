import { usePromise } from "@raycast/utils";
import { createCatalog } from "../catalog";
import { gatewaySettings } from "../gateway-settings";

export function useModels() {
  return usePromise(async () => {
    const settings = gatewaySettings();
    return createCatalog(settings).commandModels(settings.preferred);
  });
}
