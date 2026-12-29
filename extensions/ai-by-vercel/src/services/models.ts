import { createCatalog } from "../catalog";
import { gatewaySettings } from "../gateway-settings";

export async function availableModels() {
  const settings = gatewaySettings();
  const models = await createCatalog(settings).commandModels(settings.preferred);
  return { models, tokenPassOnly: settings.tokenPassOnly };
}
