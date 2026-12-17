import { OAuth } from "@raycast/api";
import { getAccessToken, OAuthService, withAccessToken } from "@raycast/utils";
import { getFirefliesConfig } from "@/shared/config/env";

const OAUTH_SCOPES = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "meetings.read.user",
  "meetings.read.team",
  "calendar.read",
  "bot.join",
].join(" ");

function createOAuthService(): OAuthService {
  const config = getFirefliesConfig();
  const client = new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.Web,
    providerName: "Fireflies.ai",
    providerIcon: "extension-icon.png",
    providerId: config.oauthProviderId,
    description: "Connect your Fireflies.ai account to search meetings, open Meeting Prep, and invite Fred.",
  });

  return new OAuthService({
    client,
    clientId: config.oauthClientId,
    scope: OAUTH_SCOPES,
    authorizeUrl: `${config.oidcIssuerUrl}/auth/oidc/authorize`,
    tokenUrl: `${config.oidcIssuerUrl}/auth/oidc-oauth/token`,
    refreshTokenUrl: `${config.oidcIssuerUrl}/auth/oidc-oauth/token`,
    bodyEncoding: "url-encoded",
  });
}

let cachedService: OAuthService | null = null;

export function getFirefliesOAuthService(): OAuthService {
  if (!cachedService) {
    cachedService = createOAuthService();
  }
  return cachedService;
}

export const withFirefliesAuth = withAccessToken(getFirefliesOAuthService());

export function getFirefliesAccessToken(): string {
  const { token } = getAccessToken();
  return token;
}
