import { Cache, OAuth } from "@raycast/api";
import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { OAuthService } from "@raycast/utils";
import { apiUrl, getWebUrl } from "./urls";

const client = new OAuth.PKCEClient({
  description: "Connect your Resilience Club account to manage your habits and your tasks from Raycast.",
  providerIcon: "icon.png",
  providerId: "resilience-club",
  providerName: "Resilience Club",
  redirectMethod: OAuth.RedirectMethod.Web,
});

export const oauthService = new OAuthService({
  authorizeUrl: getWebUrl("/oauth/authorize"),
  bodyEncoding: "url-encoded",
  client,
  clientId: "raycast",
  scope: "habits tasks",
  tokenUrl: `${apiUrl}/oauth/token`,
});

export async function removeLocalTokens() {
  await client.removeTokens();

  new Cache().clear();
}

export async function removeCachedData() {
  const directory = new Cache().storageDirectory;

  if (!existsSync(directory)) {
    return;
  }

  for (const entry of await readdir(directory)) {
    await rm(join(directory, entry), { force: true, recursive: true });
  }
}

export async function getStoredToken() {
  const tokens = await client.getTokens();

  return tokens?.accessToken;
}
