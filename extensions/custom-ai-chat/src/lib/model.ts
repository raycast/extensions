import type { ModelRef } from "../types";

export interface ModelGroup {
  name: string;
  models: ModelRef[];
}

/** Group models by provider id, preserving each provider's display name and config order. */
export function groupModelsByProvider(models: ModelRef[]): Map<string, ModelGroup> {
  const grouped = new Map<string, ModelGroup>();
  for (const model of models) {
    const group = grouped.get(model.providerId) ?? { name: model.providerName, models: [] };
    group.models.push(model);
    grouped.set(model.providerId, group);
  }
  return grouped;
}
