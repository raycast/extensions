import { Octokit } from "@octokit/rest";
import { getPreferenceValues } from "@raycast/api";
import { OAuthService } from "@raycast/utils";
import { GraphQLClient } from "graphql-request";

import { getSdk } from "../generated/graphql";
import { getGitHubHost } from "../helpers/github-host-preference";

let github: ReturnType<typeof getSdk> | null = null;
let octokit: Octokit | null = null;
let authToken: string | null = null;

const preferences = getPreferenceValues<Preferences>();
const host = getGitHubHost();

function onAuthorize({ token, type }: { token: string; type: string }) {
  if (host.isEnterprise && type !== "personal") {
    throw new Error("A GitHub Token is required in the extension preferences when a GitHub URL is set.");
  }

  const authorization = type === "personal" ? `token ${token}` : `bearer ${token}`;

  authToken = token;
  github = getSdk(new GraphQLClient(host.graphqlUrl, { headers: { authorization } }));
  octokit = new Octokit({ auth: token, baseUrl: host.restApiUrl });
}

export const githubOAuthService = OAuthService.github({
  personalAccessToken: preferences.personalAccessToken,
  scope: "notifications repo project read:org read:user read:packages",
  onAuthorize,
});

export function getGitHubClient() {
  if (!github || !octokit) {
    throw new Error("GitHub clients not initialized");
  }

  return { github, octokit, token: authToken };
}
