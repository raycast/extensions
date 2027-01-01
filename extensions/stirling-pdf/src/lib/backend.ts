export const CLOUD_URL = "https://api.stirling.com";

export interface BackendPreferences {
  backend?: string;
  cloudApiKey?: string;
  selfHostedUrl?: string;
  selfHostedApiKey?: string;
}

export interface Backend {
  kind: "cloud" | "selfHosted";
  baseUrl: string;
  apiKey?: string;
}

/** The preferences do not describe a usable server. The user can fix it in the extension preferences. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

export function resolveBackend(preferences: BackendPreferences): Backend {
  if (preferences.backend === "cloud") {
    const apiKey = preferences.cloudApiKey?.trim();
    if (!apiKey) throw new ConfigError("Stirling Cloud needs an API key. Add it in the extension preferences.");
    return { kind: "cloud", baseUrl: CLOUD_URL, apiKey };
  }
  if (preferences.backend === "selfHosted") {
    return {
      kind: "selfHosted",
      baseUrl: normalizeServerUrl(preferences.selfHostedUrl),
      apiKey: preferences.selfHostedApiKey?.trim() || undefined,
    };
  }
  throw new ConfigError("Choose Stirling Cloud or Self-hosted in the extension preferences.");
}

function normalizeServerUrl(value: string | undefined): string {
  const trimmed = value?.trim();
  if (!trimmed) throw new ConfigError("Add the URL of your Stirling PDF server in the extension preferences.");
  const invalid = new ConfigError("The server URL is not valid. Use a full URL such as http://localhost:8080.");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw invalid;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw invalid;
  url.search = "";
  url.hash = "";
  return url
    .toString()
    .replace(/\/+$/, "")
    .replace(/\/api(\/v1)?$/, "");
}
