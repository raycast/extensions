import type { HubConfig } from "../domain/types";

export type ConfigMutation = HubConfig | ((current: HubConfig) => HubConfig);

export function applyConfigMutation(current: HubConfig | undefined, mutation: ConfigMutation): HubConfig {
  if (!current) throw new Error("The configuration is not loaded.");
  return typeof mutation === "function" ? mutation(current) : mutation;
}
