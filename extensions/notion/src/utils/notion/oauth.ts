import { Client } from "@notionhq/client";
import { OAuth, getPreferenceValues } from "@raycast/api";
import { OAuthService } from "@raycast/utils";

export const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Notion",
  providerIcon: "notion-logo.png",
  providerId: "notion",
  description: "Connect your Notion account",
});

const { notion_token } = getPreferenceValues<Preferences>();

let notion: Client | null = null;

export const notionService = new OAuthService({
  client,
  clientId: "c843219a-d93c-403c-8e4d-e8aa9a987494",
  scope: "",
  authorizeUrl: "https://notion.oauth.raycast.com/authorize",
  tokenUrl: "https://notion.oauth.raycast.com/token",
  personalAccessToken: notion_token?.trim() || undefined,
  extraParameters: { owner: "user" },
  onAuthorize({ token }) {
    notion = new Client({ auth: token });
  },
});

export async function checkNotionConnection() {
  const token = notionService.personalAccessToken || (await client.getTokens())?.accessToken;
  if (!token) return false;

  await new Client({ auth: token }).users.me({});
  return true;
}

export async function reconnectNotion() {
  if (notionService.personalAccessToken) {
    throw new Error("Clear the Internal Integration Secret in extension preferences before connecting with OAuth.");
  }

  const previousTokens = await client.getTokens();
  const previousClient = notion;

  try {
    // authorize reuses saved credentials, so clear them to force a new sign-in.
    await client.removeTokens();
    const token = await notionService.authorize();
    const newClient = new Client({ auth: token });
    await newClient.users.me({});
    notion = newClient;
  } catch (error) {
    notion = previousClient;
    if (previousTokens) {
      await client.setTokens({
        accessToken: previousTokens.accessToken,
        refreshToken: previousTokens.refreshToken,
        idToken: previousTokens.idToken,
        scope: previousTokens.scope,
        expiresIn:
          previousTokens.expiresIn === undefined
            ? undefined
            : Math.max(0, previousTokens.expiresIn - (Date.now() - previousTokens.updatedAt.getTime()) / 1000),
      });
    } else {
      await client.removeTokens();
    }
    throw error;
  }
}

export function getNotionClient() {
  if (!notion) {
    throw new Error("No Notion client initialized");
  }

  return notion;
}

/**
 * Returns the stored Notion access token without starting authorization, or `undefined` when
 * the user isn't connected. Safe to call from widgets, which must not open sign-in on their own.
 */
export async function getStoredNotionToken(): Promise<string | undefined> {
  if (notionService.personalAccessToken) return notionService.personalAccessToken;

  const tokens = await client.getTokens();
  return tokens?.accessToken || undefined;
}

/**
 * Creates a Notion client from the stored token without starting authorization.
 * Returns `null` when the user isn't connected.
 */
export async function getStoredNotionClient(): Promise<Client | null> {
  const token = await getStoredNotionToken();
  if (!token) return null;

  // Keep requests well under the 30-second widget refresh timeout.
  notion = new Client({ auth: token, timeoutMs: 15_000 });
  return notion;
}
