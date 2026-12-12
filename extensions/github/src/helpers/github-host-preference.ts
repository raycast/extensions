import { getPreferenceValues } from "@raycast/api";

import { GitHubHost, resolveGitHubHost } from "./github-host";

let cached: { input: string | undefined; host: GitHubHost } | null = null;

export function getGitHubHost(): GitHubHost {
  const { githubUrl } = getPreferenceValues<Preferences>();
  if (!cached || cached.input !== githubUrl) {
    try {
      cached = { input: githubUrl, host: resolveGitHubHost(githubUrl) };
    } catch (error) {
      throw new Error(`Invalid GitHub URL in extension preferences: ${githubUrl}`, { cause: error });
    }
  }
  return cached.host;
}
