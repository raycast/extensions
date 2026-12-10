import { getPreferenceValues } from "@raycast/api";
import { parseCustomHeaders } from "./headers";

export async function getApiConfig() {
  const preferences = getPreferenceValues<Preferences>();
  const { apiUrl, apiKey, customHeaders } = preferences;
  if (!apiUrl || !apiKey) {
    throw new Error("API configuration is not initialized");
  }
  return {
    apiUrl,
    apiKey,
    customHeaders: parseCustomHeaders(customHeaders),
  };
}

export function getCustomHeadersSafe(): Record<string, string> {
  try {
    const { customHeaders } = getPreferenceValues<Preferences>();
    return parseCustomHeaders(customHeaders);
  } catch {
    return {};
  }
}
