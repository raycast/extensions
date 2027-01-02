import { getPreferenceValues } from "@raycast/api";
import { ApiClient } from "./lib/http";
import { ReadApi } from "./lib/read";

export function readApi(): ReadApi {
  const { serverUrl, apiToken, aiLanguage } = getPreferenceValues<Preferences>();
  return new ReadApi(new ApiClient({ baseUrl: serverUrl, token: apiToken }), aiLanguage || "en");
}
