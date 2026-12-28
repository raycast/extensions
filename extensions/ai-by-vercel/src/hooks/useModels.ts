import { usePromise } from "@raycast/utils";
import { createCatalog } from "../catalog";
import { gatewaySettings } from "../gateway-settings";

export function useModels() {
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const settings = gatewaySettings();
    const models = await createCatalog(settings).commandModels(settings.preferred);
    return { models, tokenPassOnly: settings.tokenPassOnly };
  });
  return { ...data, isLoading, error, revalidate };
}
