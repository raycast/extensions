import { Cache, getPreferenceValues } from "@raycast/api";

export function gatewaySettings() {
  const { AI_GATEWAY_API_KEY, tokenPassOnly, AI_MODEL } = getPreferenceValues<Preferences>();
  return { apiKey: AI_GATEWAY_API_KEY.trim(), tokenPassOnly, preferred: AI_MODEL, cache: new Cache() };
}
