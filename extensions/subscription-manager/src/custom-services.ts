import { ServiceDefinition, Subscription } from "./types";

function normalizeServiceUrl(url: string | undefined, fallbackName: string): string {
  const trimmed = url?.trim();
  if (!trimmed) return `${fallbackName.toLowerCase().replace(/\s+/g, "")}.com`;

  try {
    return new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`).hostname;
  } catch {
    return trimmed.replace(/^https?:\/\//, "").split("/")[0];
  }
}

export function getCustomServices(
  subscriptions: Subscription[],
  presetServices: ServiceDefinition[],
): ServiceDefinition[] {
  const services = new Map<string, ServiceDefinition>();

  for (const subscription of subscriptions) {
    const domain = normalizeServiceUrl(subscription.iconUrl, subscription.name);
    const isPreset = presetServices.some(
      (service) => service.name === subscription.name && (!subscription.iconUrl || service.domain === domain),
    );
    if (isPreset) continue;

    services.set(subscription.name.toLowerCase(), {
      name: subscription.name,
      domain,
      category: subscription.category,
      custom: true,
    });
  }

  return [...services.values()].sort((a, b) => a.name.localeCompare(b.name));
}
