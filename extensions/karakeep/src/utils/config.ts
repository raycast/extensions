import { getPreferenceValues } from "@raycast/api";
import { isCustomHeadersError, parseCustomHeaders } from "./headers";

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

export function getCustomHeadersError(): string | undefined {
  try {
    const { customHeaders } = getPreferenceValues<Preferences>();
    parseCustomHeaders(customHeaders);
    return undefined;
  } catch (error) {
    if (isCustomHeadersError(error)) {
      return error.message;
    }
    return error instanceof Error ? error.message : "Custom headers are invalid";
  }
}

export function getCustomHeadersSafe(): Record<string, string> {
  try {
    const { customHeaders } = getPreferenceValues<Preferences>();
    return parseCustomHeaders(customHeaders);
  } catch {
    return {};
  }
}
