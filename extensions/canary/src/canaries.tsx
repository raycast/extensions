import { Action, ActionPanel, Color, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { getAccessToken, OAuthService, useCachedPromise, withAccessToken } from "@raycast/utils";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { useMemo } from "react";

const github = OAuthService.github({
  scope: "repo read:org",
  personalAccessToken: getPreferenceValues<Preferences.Canaries>().personalAccessToken || undefined,
});

const PR_PAGE_SIZE = 50;
const MAX_PR_PAGES = 6;
const URL_PATTERN = /https?:\/\/[^\s)>\]]+/g;
// CI tags the line it owns with a hidden marker, e.g. "- [SaaS Canary](<url>) <!-- canary-preview -->".
const CANARY_MARKER = /<!--\s*[\w-]*canary[\w-]*\s*-->/i;
// Without a marker: a link labelled in plain words, e.g. "[Signup Canary](<url>)", or "Canary …: <url>". File links
// such as [`libs/pr-canary-name.ts`](…) in generated sections don't count.
const LABELLED_URL =
  /\[[^\]\n`/.]*canary[^\]\n`/.]*\]\((https?:\/\/[^\s)>\]]+)|canary[^:\n]*:\s*(https?:\/\/[^\s)>\]]+)/gi;
const VERSION_TIMEOUT_MS = 10_000;
const DEFAULT_VERSION_PATH = "/build-info.json";
const MAX_VERSION_FOLDERS = 4;
const COMMIT = /^[0-9a-f]{7,40}$/i;
const COMMIT_KEYS = ["commit", "sha", "gitCommit", "revision", "version"];

interface Matchers {
  urlPrefix: string;
  extraUrlPrefix: string;
}

interface PullRequest {
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  headRefName: string;
  updatedAt: string;
  headRefOid: string;
  canaryUrl?: string;
  extraUrl?: string;
}

interface CanaryTarget {
  number: number;
  canaryUrl: string;
  headRefOid: string;
}

// What the canary reports about the commit it runs, compared with the PR's latest commit.
type CanaryCommit = { head: string } & ({ version: string; isLatest: boolean } | { error: string; status?: number });

interface GqlPr {
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  headRefName: string;
  updatedAt: string;
  headRefOid: string;
  body: string;
}

const PRS_QUERY = `
query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: ${PR_PAGE_SIZE}, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number title url isDraft headRefName updatedAt headRefOid body
      }
    }
  }
}`;

export default withAccessToken(github)(Command);

function Command() {
  const {
    repo,
    urlPrefix = "",
    extraUrlPrefix = "",
    checkCanaryCommit = true,
    versionPath = "",
  } = getPreferenceValues<Preferences.Canaries>();
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchPrs, [repo, { urlPrefix, extraUrlPrefix }]);
  // The list cached by an older version of the extension may lack newer fields; skip those entries until the fetch
  // that is already running replaces them.
  const prs = useMemo(() => (data ?? []).filter((pr) => typeof pr.headRefOid === "string"), [data]);

  // Checked after the list is shown, so a slow or sleeping canary doesn't hold back the pull requests.
  const targets = useMemo(
    () =>
      prs.flatMap((pr) =>
        pr.canaryUrl ? [{ number: pr.number, canaryUrl: pr.canaryUrl, headRefOid: pr.headRefOid }] : [],
      ),
    [prs],
  );
  const commitPath = checkCanaryCommit ? versionPath.trim() || DEFAULT_VERSION_PATH : "";
  const {
    data: commits,
    isLoading: commitsLoading,
    revalidate: revalidateCommits,
  } = useCachedPromise(fetchCanaryCommits, [targets, commitPath], {
    execute: Boolean(commitPath) && targets.length > 0,
    keepPreviousData: true,
  });
  const refresh = () => {
    revalidate();
    if (commitPath) revalidateCommits();
  };

  return (
    <List isLoading={isLoading || commitsLoading} searchBarPlaceholder="Filter my PRs…">
      {error ? (
        <List.EmptyView icon={Icon.ExclamationMark} title="Couldn't load pull requests" description={error.message} />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={isLoading ? "Loading pull requests…" : "No open pull requests"}
          description={isLoading ? undefined : `No open PRs authored by you in ${repo}`}
        />
      )}
      {prs.map((pr) => (
        <List.Item
          key={pr.number}
          title={pr.title}
          subtitle={pr.headRefOid.slice(0, 7)}
          keywords={[pr.headRefName, String(pr.number), `#${pr.number}`]}
          icon={pr.isDraft ? { source: Icon.Circle, tintColor: Color.SecondaryText } : Icon.CircleProgress100}
          accessories={[
            canaryAccessory(pr, commitPath ? commits?.[pr.number] : undefined),
            { date: new Date(pr.updatedAt) },
          ]}
          actions={
            <ActionPanel>
              {pr.canaryUrl && <Action.OpenInBrowser title="Open Canary" icon={Icon.Globe} url={pr.canaryUrl} />}
              <Action.OpenInBrowser
                title="Open Pull Request"
                icon={Icon.Code}
                url={pr.url}
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              />
              {pr.extraUrl && (
                <Action.OpenInBrowser
                  title="Open Extra Link"
                  icon={Icon.Link}
                  url={pr.extraUrl}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                />
              )}
              {pr.canaryUrl && (
                <Action.CopyToClipboard
                  title="Copy Canary URL"
                  icon={Icon.Clipboard}
                  content={pr.canaryUrl}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
              )}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

async function fetchPrs(repo: string, matchers: Matchers): Promise<PullRequest[]> {
  const viewer = await checkRepositoryAccess(repo);
  const q = `is:pr is:open author:${viewer} repo:${repo} sort:updated-desc`;

  const prs: GqlPr[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PR_PAGES; page++) {
    const { search }: { search: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: GqlPr[] } } =
      await graphql(PRS_QUERY, { q, after });
    prs.push(...search.nodes.filter((n) => n?.number));
    if (!search.pageInfo.hasNextPage) break;
    after = search.pageInfo.endCursor;
  }

  return prs.map((pr) => toPullRequest(pr, matchers));
}

async function fetchCanaryCommits(targets: CanaryTarget[], versionPath: string): Promise<Record<number, CanaryCommit>> {
  const results = await Promise.all(
    targets.map(async (t) => [t.number, await fetchCanaryCommit(t.canaryUrl, versionPath, t.headRefOid)] as const),
  );
  return Object.fromEntries(results);
}

// Asks the canary itself which commit it runs, e.g. /build-info.json → {"version":"d2e2463"}. A canary served under a
// path (https://host/pr-1/login/user) keeps the file in its own folder, so each folder of the canary URL is tried,
// deepest first, down to the host root.
async function fetchCanaryCommit(canaryUrl: string, versionPath: string, headRefOid: string): Promise<CanaryCommit> {
  const head = headRefOid.slice(0, 7);
  try {
    const canary = new URL(canaryUrl);
    const urls = canaryFolders(canary).map(
      (folder) => new URL(versionPath.replace(/^\/+/, ""), canary.origin + folder),
    );
    if (urls.some((url) => url.origin !== canary.origin) || !/^https?:$/.test(canary.protocol)) {
      return { head, error: "Canary Version Path must be a path on the canary's own host" };
    }
    // The link comes from a PR description, so never let it point these automatic requests at this computer or its network.
    if (await isPrivateHost(canary.hostname)) {
      return { head, error: `Not checked: ${canary.hostname} is a local or private-network address` };
    }

    const signal = AbortSignal.timeout(VERSION_TIMEOUT_MS);
    const misses: string[] = [];
    let status: number | undefined;
    for (const url of urls) {
      const response = await fetch(url, { signal });
      status = response.ok ? undefined : response.status;
      const version = response.ok ? findCommit(await response.text()) : undefined;
      if (version) return { head, version, isLatest: headRefOid.toLowerCase().startsWith(version.toLowerCase()) };
      misses.push(`${url.pathname} ${response.ok ? "has no commit" : `responded ${response.status}`}`);
    }
    // The host root decides the status: deeper folders that don't exist often answer 403 on static hosting.
    return { head, error: `${canary.host}: ${misses.join(", ")}`, status };
  } catch (e) {
    return { head, error: e instanceof Error ? e.message : String(e) };
  }
}

// Folders of the canary URL, deepest first and ending with the host root. The whole path counts as a folder too, since a
// link like /pr-1 can name the preview itself: /pr-1/login/user → /pr-1/login/user/, /pr-1/login/, /pr-1/, /.
function canaryFolders(canary: URL): string[] {
  const segments = canary.pathname
    .split("/")
    .filter(Boolean)
    .slice(0, MAX_VERSION_FOLDERS - 1);
  return segments.map((_, i) => `/${segments.slice(0, segments.length - i).join("/")}/`).concat("/");
}

async function isPrivateHost(hostname: string): Promise<boolean> {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  return addresses.some(isPrivateAddress);
}

function isPrivateAddress(address: string): boolean {
  const ip = address.toLowerCase();
  if (isIP(ip) === 6) {
    // IPv4-mapped addresses, e.g. ::ffff:127.0.0.1, which URL parsing turns into ::ffff:7f00:1.
    const mapped = ip.match(/^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/);
    if (mapped) {
      if (mapped[1]) return isPrivateAddress(mapped[1]);
      const hi = parseInt(mapped[2], 16);
      const lo = parseInt(mapped[3], 16);
      return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return ip === "::" || ip === "::1" || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip);
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

// Accepts a JSON object with the commit under a common key, or a plain-text file that holds only the commit.
function findCommit(body: string): string | undefined {
  const text = body.trim();
  if (COMMIT.test(text)) return text;
  try {
    const json = JSON.parse(text) as Record<string, unknown>;
    return COMMIT_KEYS.map((key) => json?.[key])
      .find((v): v is string => typeof v === "string" && COMMIT.test(v.trim()))
      ?.trim();
  } catch {
    return undefined;
  }
}

// Green when the canary runs the latest commit (or the check hasn't answered yet), yellow when it runs an older one,
// orange when its commit couldn't be read, red when the canary refuses the request (403).
function canaryAccessory({ canaryUrl, headRefOid }: PullRequest, commit?: CanaryCommit): List.Item.Accessory {
  if (!canaryUrl) return { tag: { value: "no canary", color: Color.SecondaryText } };
  // A result for an earlier commit of this PR is stale until the check reruns.
  if (!commit || commit.head !== headRefOid.slice(0, 7)) return { tag: { value: "canary", color: Color.Green } };
  if ("error" in commit) {
    return {
      tag: { value: "canary", color: commit.status === 403 ? Color.Red : Color.Orange },
      tooltip: `Couldn't read the canary's commit: ${commit.error}`,
    };
  }
  return commit.isLatest
    ? { tag: { value: "canary", color: Color.Green }, tooltip: `Canary runs ${commit.version}, the latest commit` }
    : {
        tag: { value: "canary", color: Color.Yellow },
        tooltip: `Canary runs ${commit.version}, but the latest commit is ${commit.head}`,
      };
}

// Handles GraphQL errors itself so a hidden repository (SAML enforcement, missing OAuth approval) gets an actionable message.
async function checkRepositoryAccess(repo: string): Promise<string> {
  const [owner, name] = repo.split("/");
  const { data, errors } = await graphqlRaw<{
    viewer: { login: string };
    repository: { nameWithOwner: string } | null;
  }>(
    "query($owner: String!, $name: String!) { viewer { login } repository(owner: $owner, name: $name) { nameWithOwner } }",
    { owner, name },
  );
  if (!data.repository) {
    const tokenType = getAccessToken().type === "personal" ? "personal access token" : "OAuth";
    throw new Error(
      `Signed in as ${data.viewer.login} (${tokenType}), but ${repo} is not visible. Check the repository name, and that the organization approved Raycast's GitHub OAuth app (or set a Personal Access Token in preferences).${errors.length ? ` GitHub said: ${errors.join("; ")}` : ""}`,
    );
  }
  return data.viewer.login;
}

async function graphqlRaw<T>(
  query: string,
  variables: Record<string, string | null> = {},
): Promise<{ data: T; errors: string[] }> {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${getAccessToken().token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
  const json = (await response.json()) as { data?: T; errors?: { message: string }[] };
  // GitHub repeats the same error once per affected node, e.g. per pull request.
  const errors = [...new Set(json.errors?.map((e) => e.message))];
  if (!json.data) throw new Error(errors.join("; ") || "GitHub API returned no data");
  return { data: json.data, errors };
}

async function graphql<T>(query: string, variables: Record<string, string | null> = {}): Promise<T> {
  const { data, errors } = await graphqlRaw<T>(query, variables);
  if (errors.length) throw new Error(errors.join("; "));
  return data;
}

// The links come from the PR description, which CI rewrites in place. Only the author (you) and people with write
// access to the repository can edit it.
function toPullRequest(pr: GqlPr, matchers: Matchers): PullRequest {
  const body = pr.body ?? "";
  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    isDraft: pr.isDraft,
    headRefName: pr.headRefName,
    updatedAt: pr.updatedAt,
    headRefOid: pr.headRefOid,
    canaryUrl: matchers.urlPrefix ? findPrefixedUrl(body, matchers.urlPrefix) : findCanaryUrl(body),
    extraUrl: matchers.extraUrlPrefix ? findPrefixedUrl(body, matchers.extraUrlPrefix) : undefined,
  };
}

// The URL on a line CI marked as the canary, else the first link labelled Canary.
function findCanaryUrl(body: string): string | undefined {
  const marked = body
    .split("\n")
    .filter((line) => CANARY_MARKER.test(line))
    .flatMap((line) => line.match(URL_PATTERN) ?? []);
  const labelled = [...body.matchAll(LABELLED_URL)].map((match) => match[1] ?? match[2]);
  return [...marked, ...labelled].find(isPreviewUrl);
}

function findPrefixedUrl(body: string, prefix: string): string | undefined {
  return body.match(URL_PATTERN)?.find((url) => url.startsWith(prefix));
}

// A preview is never hosted on GitHub: links there point at files, issues or CI runs.
function isPreviewUrl(url: string): boolean {
  try {
    return !/(^|\.)github\.com$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}
