// OAuth runs against the global issuer; API requests derive their region from
// the issued token. The public registration needs no embedded client secret.
export const oauthConfig = {
  registrationUrl: "https://platform.bird.com/v1/oauth/register",
  authorizeUrl: "https://platform.bird.com/v1/oauth/authorize",
  tokenUrl: "https://platform.bird.com/v1/oauth/token",
  revocationUrl: "https://platform.bird.com/v1/oauth/revoke",
  redirectUri: "https://raycast.com/redirect?packageName=Extension",
} as const;
