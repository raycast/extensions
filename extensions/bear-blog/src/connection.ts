import { getPreferenceValues } from "@raycast/api";
import { BearApi } from "./bear-api";

export function bear() {
  const { apiUrl, apiKey } = getPreferenceValues<Preferences>();
  return new BearApi(apiUrl, apiKey);
}
