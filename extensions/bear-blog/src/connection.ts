import { getPreferenceValues } from "@raycast/api";
import { BearApi } from "./bear-api";

export function bear({ apiUrl, apiKey } = getPreferenceValues<Preferences>()) {
  return new BearApi(apiUrl, apiKey);
}
