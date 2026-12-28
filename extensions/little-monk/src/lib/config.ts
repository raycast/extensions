export const API_BASE_URL = (process.env.LITTLE_MONK_API_URL ?? "https://app.littlemonk.app").replace(/\/$/, "");
export const WEB_APP_URL = API_BASE_URL;
export const PRICING_URL = "https://littlemonk.app/pricing";

export const OAUTH_AUTHORIZE_URL = "https://nflgnbyadbdgbqsrnkzf.supabase.co/auth/v1/oauth/authorize";
export const OAUTH_TOKEN_URL = "https://nflgnbyadbdgbqsrnkzf.supabase.co/auth/v1/oauth/token";
export const OAUTH_SCOPE = "openid email profile offline_access";

export const OAUTH_CLIENT_ID_PLACEHOLDER = "REPLACE_WITH_SUPABASE_OAUTH_CLIENT_ID";

/**
 * Public OAuth 2.1 PKCE client ID registered in Supabase Auth (token_endpoint_auth_method: "none",
 * redirect URI: https://raycast.com/redirect?packageName=Extension).
 */
export const OAUTH_CLIENT_ID =
  process.env.LITTLE_MONK_OAUTH_CLIENT_ID?.trim() || "06bfbcc2-0328-456f-b14f-befab7b950be";

export function isOAuthConfigured(): boolean {
  return Boolean(OAUTH_CLIENT_ID && OAUTH_CLIENT_ID !== OAUTH_CLIENT_ID_PLACEHOLDER);
}
