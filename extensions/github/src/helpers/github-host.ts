export type GitHubHost = {
  hostname: string;
  webUrl: string;
  restApiUrl: string;
  graphqlUrl: string;
  isEnterprise: boolean;
};

const DEFAULT_WEB_URL = "https://github.com";

export function resolveGitHubHost(input?: string | null): GitHubHost {
  const trimmed = input?.trim();
  if (!trimmed) return defaultHost();

  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("GitHub URL must start with https:// or http://");
  }
  if (url.hostname === "github.com" || url.hostname === "www.github.com") return defaultHost();

  const webUrl = `${url.protocol}//${url.host}`;
  if (url.hostname.endsWith(".ghe.com")) {
    const apiBase = `${url.protocol}//api.${url.host}`;
    return {
      hostname: url.hostname,
      webUrl,
      restApiUrl: apiBase,
      graphqlUrl: `${apiBase}/graphql`,
      isEnterprise: true,
    };
  }

  return {
    hostname: url.hostname,
    webUrl,
    restApiUrl: `${webUrl}/api/v3`,
    graphqlUrl: `${webUrl}/api/graphql`,
    isEnterprise: true,
  };
}

function defaultHost(): GitHubHost {
  return {
    hostname: "github.com",
    webUrl: DEFAULT_WEB_URL,
    restApiUrl: "https://api.github.com",
    graphqlUrl: "https://api.github.com/graphql",
    isEnterprise: false,
  };
}

export function isGitHubHostname(host: GitHubHost, hostname: string) {
  return hostname === host.hostname || (!host.isEnterprise && hostname === "www.github.com");
}

export function toWebUrl(host: GitHubHost, apiUrl: string) {
  return apiUrl.replace(`${host.restApiUrl}/repos`, host.webUrl);
}
