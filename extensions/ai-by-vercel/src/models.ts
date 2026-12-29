import type { AI } from "@raycast/api";
import { gatewaySettings } from "./gateway-settings";
import { createModelProvider } from "./model-provider";

export const getModels: AI.GetModels = () => createModelProvider(gatewaySettings()).getModels();
export const streamCompletion: AI.StreamCompletion = (model, request) =>
  createModelProvider(gatewaySettings()).streamCompletion(model, request);
