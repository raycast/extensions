import { environment, getPreferenceValues } from "@raycast/api";

export interface FirefliesPreferences {
  preferDesktopApp?: boolean;
}

export interface FirefliesConfig {
  preferDesktopApp: boolean;
  oauthProviderId: string;
  oauthClientId: string;
  apiBaseUrl: string;
  oidcIssuerUrl: string;
  webAppUrl: string;
  desktopScheme: string;
}

const PRODUCTION_CONFIG = {
  oauthProviderId: "fireflies",
  oauthClientId: "453133ea-eac4-4a15-b731-7366f4f1b464",
  apiBaseUrl: "https://api.fireflies.ai/graphql",
  oidcIssuerUrl: "https://user-service-rest.fireflies.ai",
  webAppUrl: "https://app.fireflies.ai",
  desktopScheme: "fireflies",
} as const;

const STAGING_CONFIG = {
  oauthProviderId: "fireflies-staging",
  oauthClientId: "d9f0fd61-c40c-4325-b1aa-456a632ed139",
  apiBaseUrl: "https://api.fireflies.dev/graphql",
  oidcIssuerUrl: "https://user-service-rest.fireflies.dev",
  webAppUrl: "https://next.fireflies.dev",
  desktopScheme: "fireflies",
} as const;

export function getFirefliesConfig(): FirefliesConfig {
  const prefs = getPreferenceValues<FirefliesPreferences>();
  const envConfig = environment.isDevelopment ? STAGING_CONFIG : PRODUCTION_CONFIG;

  return {
    preferDesktopApp: prefs.preferDesktopApp ?? true,
    ...envConfig,
  };
}
