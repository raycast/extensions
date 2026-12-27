import { Cache, getPreferenceValues } from "@raycast/api";
import type { AIPreferences } from "./types";

export function gatewaySettings() {
  const { AI_GATEWAY_API_KEY, tokenPassOnly, AI_MODEL } = getPreferenceValues<AIPreferences>();
  return { apiKey: AI_GATEWAY_API_KEY.trim(), tokenPassOnly, preferred: AI_MODEL, cache: new Cache() };
}
