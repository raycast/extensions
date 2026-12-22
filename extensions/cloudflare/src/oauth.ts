import { getPreferenceValues, OAuth } from '@raycast/api';
import { OAuthService, withAccessToken } from '@raycast/utils';
import Service from './service';
import { ensureServiceInitialized } from './service-initialization';

const AUTHORIZE_URL = 'https://dash.cloudflare.com/oauth2/auth';
const TOKEN_URL = 'https://dash.cloudflare.com/oauth2/token';
const CLOUDFLARE_OAUTH_CLIENT_ID = 'ca72e69f68c3b5e273033c5f18eb7adc';

export const CLOUDFLARE_OAUTH_SCOPES = [
  'account-settings.read',
  'analytics.read',
  'cache.purge',
  'dns.read',
  'dns.write',
  'memberships.read',
  'page.read',
  'ssl-and-certificates.read',
  'workers-routes.read',
  'workers-scripts.read',
  'zone.read',
  'zone-settings.read',
  'offline_access',
] as const;

const { token } = getPreferenceValues<ExtensionPreferences>();
const personalAccessToken = token?.trim() || undefined;

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: 'Cloudflare',
  providerIcon: 'icon.png',
  providerId: 'cloudflare',
  description: 'Connect your Cloudflare account to Raycast.',
});

let service: Service | undefined;

function initializeCloudflareService(accessToken: string): Service {
  service = new Service(accessToken);
  return service;
}

export const cloudflare = new OAuthService({
  client,
  clientId: CLOUDFLARE_OAUTH_CLIENT_ID,
  scope: [...CLOUDFLARE_OAUTH_SCOPES],
  authorizeUrl: AUTHORIZE_URL,
  tokenUrl: TOKEN_URL,
  refreshTokenUrl: TOKEN_URL,
  bodyEncoding: 'url-encoded',
  personalAccessToken,
  onAuthorize({ token: accessToken }: { token: string }) {
    initializeCloudflareService(accessToken);
  },
});

export const withCloudflareAccessToken = withAccessToken(cloudflare);

export function getCloudflareService(): Service {
  if (!service) {
    throw new Error('Cloudflare client is not initialized.');
  }

  return service;
}

/**
 * Returns the service when stored credentials can be reused without user
 * interaction, as required for automatic widget refreshes.
 */
export async function getStoredCloudflareService(): Promise<
  Service | undefined
> {
  if (service) return service;
  if (personalAccessToken) {
    return initializeCloudflareService(personalAccessToken);
  }

  const tokens = await client.getTokens();
  if (!tokens?.accessToken) return undefined;
  if (tokens.isExpired() && !tokens.refreshToken) return undefined;

  return initializeCloudflareService(await cloudflare.authorize());
}

export const usesPersonalAccessToken = personalAccessToken !== undefined;

/** Drops the stored OAuth tokens and signs in again to grant all scopes. */
export async function reconnectCloudflare(): Promise<void> {
  await client.removeTokens();
  service = undefined;
  await cloudflare.authorize();
}

export async function getAuthenticatedCloudflareService(): Promise<Service> {
  return ensureServiceInitialized({
    currentService: service,
    personalAccessToken,
    authorize: cloudflare.authorize,
    initialize: initializeCloudflareService,
  });
}
