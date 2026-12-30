import { OAuth } from "@raycast/api";
import { OAuthService } from "@raycast/utils";

const clientId = "7bbb789c01ff44ed842907b7a80c404f";
const tokenUrl = "https://accounts.spotify.com/api/token";

const scope = [
  "playlist-modify-private",
  "playlist-modify-public",
  "playlist-read-collaborative",
  "playlist-read-private",
  "user-follow-read",
  "user-library-modify",
  "user-library-read",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-read-playback-state",
  "user-read-private",
  "user-top-read",
].join(" ");

export const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Spotify",
  providerIcon: "spotify-icon.svg",
  description: "Connect your Spotify account",
  providerId: "spotify",
});

export const provider = new OAuthService({
  client: oauthClient,
  clientId: clientId,
  scope: scope,
  authorizeUrl: "https://accounts.spotify.com/authorize/",
  tokenUrl,
  refreshTokenUrl: tokenUrl,
  bodyEncoding: "url-encoded",
});

// Handle corrupted PKCE tokens: clear and retry on invalid_grant
const _originalAuthorize = provider.authorize.bind(provider);
provider.authorize = async () => {
  try {
    return await _originalAuthorize();
  } catch (err) {
    if (err instanceof Error && err.message.includes("invalid_grant")) {
      await oauthClient.removeTokens();
      return await _originalAuthorize();
    }
    throw err;
  }
};

// @raycast/utils signs the user out whenever a token refresh fails. Spotify accepts each refresh token only once, so
// when two commands refresh at the same time (e.g. the menu bar in the background and the command you opened), the
// slower one is rejected although the other has just stored new tokens. Use those, and keep the tokens when Spotify
// is unavailable or rate limits the request. A refresh token Spotify revoked still signs the user out (invalid_grant).
type TokenRefresher = { refreshTokens(options: { token: string }): Promise<OAuth.TokenResponse | undefined> };
(provider as unknown as TokenRefresher).refreshTokens = async ({ token }) => {
  const response = await fetch(tokenUrl, {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, refresh_token: token, grant_type: "refresh_token" }),
  });

  if (response.ok) {
    const tokens = provider.tokenRefreshResponseParser(await response.json());
    return { ...tokens, refresh_token: tokens.refresh_token ?? token };
  }

  if (response.status === 429 || response.status >= 500) {
    throw new Error(`Spotify couldn't refresh your session (HTTP ${response.status}). Please try again later.`);
  }

  const stored = await oauthClient.getTokens();
  if (stored?.refreshToken && stored.refreshToken !== token && !stored.isExpired()) {
    const elapsedSeconds = Math.round((Date.now() - new Date(stored.updatedAt).getTime()) / 1000);
    return {
      access_token: stored.accessToken,
      refresh_token: stored.refreshToken,
      expires_in: stored.expiresIn === undefined ? undefined : Math.max(0, stored.expiresIn - elapsedSeconds),
      scope: stored.scope,
    };
  }

  throw new Error(`Spotify couldn't refresh your session: ${await response.text()}`);
};
