import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  List,
  closeMainWindow,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { getAccessToken, OAuthService, showFailureToast, useCachedPromise, withAccessToken } from "@raycast/utils";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { useEffect, useMemo } from "react";
import { postToSlack, toReviewMessage, toSlackChannel } from "./slack";

const github = OAuthService.github({
  scope: "repo read:org",
  personalAccessToken: getPreferenceValues<Preferences.Canaries>().personalAccessToken || undefined,
});

const PR_PAGE_SIZE = 50;
const MAX_PR_PAGES = 6;
// GitHub works out the merge state of each PR on request, and answers 502 when asked for about 40 at once.
const STATUS_BATCH_SIZE = 10;
const URL_PATTERN = /https?:\/\/[^\s)>\]`]+/g;
const VERSION_TIMEOUT_MS = 10_000;
// index.html rather than build-info.json: a deploy invalidates index.html on the CDN, while build-info.json can be served
// from the CDN's cache for an hour after the canary moved to a newer commit.
const DEFAULT_VERSION_PATH = "/index.html";
// The page stamps the commit it was built from into a global, e.g. window.__cxVersion="d2e2463".
const STAMPED_COMMIT = /\bwindow\.\w*(?:version|commit|sha|revision)\w*\s*=\s*(['"])([0-9a-f]{7,40})\1/i;
// CI's marker next to the canary, saying how far the deploy of the newest push got.
const DEPLOY_MARKER = "pr-head.json";
const DEPLOY_STALL_MS = 30 * 60_000;
// A cancelled run never writes a final state, so a marker left at "building" this long is ignored.
const BUILD_STALE_MS = 60 * 60_000;
const RUN_URL = /^https:\/\/github\.com\/[^/]+\/[^/]+\/actions\/runs\/\d+/;
const MAX_VERSION_FOLDERS = 4;
const COMMIT = /^[0-9a-f]{7,40}$/i;
const COMMIT_KEYS = ["commit", "sha", "gitCommit", "revision", "version"];
// Lookarounds instead of \b, so a key beside an underscore still matches, e.g. "feature/ABC-123_fix".
const JIRA_KEY = /(?<![A-Za-z0-9])([A-Z][A-Z0-9]+-\d+)(?![A-Za-z0-9])/;

type ReviewDecision = "APPROVED" | "CHANGES_REQUESTED" | "REVIEW_REQUIRED";
type Mergeable = "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
type CheckState = "SUCCESS" | "FAILURE" | "ERROR" | "PENDING" | "EXPECTED";
type MergeStateStatus = "BEHIND" | "BLOCKED" | "CLEAN" | "DIRTY" | "HAS_HOOKS" | "UNKNOWN" | "UNSTABLE";
type MergeMethod = "MERGE" | "REBASE" | "SQUASH";
type QueueState = "AWAITING_CHECKS" | "LOCKED" | "MERGEABLE" | "QUEUED" | "UNMERGEABLE";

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
  jiraKey?: string;
  canaryUrl?: string;
  extraUrl?: string;
}

interface PrStatus {
  reviewDecision: ReviewDecision | null;
  mergeable: Mergeable;
  checkState: CheckState | null;
  // Missing from a status cached by an older version of the extension.
  merge?: MergeInfo;
}

interface GqlMergeInfo {
  id: string;
  mergeStateStatus: MergeStateStatus;
  isMergeQueueEnabled: boolean;
  mergeQueueEntry: { position: number; state: QueueState } | null;
  autoMergeRequest: { enabledAt: string | null } | null;
  viewerCanEnableAutoMerge: boolean;
  viewerCanDisableAutoMerge: boolean;
}

interface MergeInfo extends GqlMergeInfo {
  method: MergeMethod;
}

type MergeStep = "merge" | "enqueue" | "enableAutoMerge" | "disableAutoMerge";

interface PrStatuses {
  statuses: Record<number, PrStatus>;
  // Set when the token couldn't read some of the review, merge or CI state; the list still works without it.
  error?: string;
}

interface GqlError {
  message: string;
  path?: (string | number)[];
}

interface GqlStatus extends GqlMergeInfo {
  reviewDecision: ReviewDecision | null;
  mergeable: Mergeable;
  commits: { nodes: { commit: { statusCheckRollup: { state: CheckState } | null } }[] };
}

interface CanaryTarget {
  number: number;
  canaryUrl: string;
  headRefOid: string;
}

type DeployState = "building" | "deploying" | "stalled" | "failed";

// Why the canary doesn't run the PR's latest commit yet, from CI's deploy marker.
interface DeployLag {
  state: DeployState;
  runUrl: string;
}

interface DeployMarker {
  sha: string;
  state: "building" | "deploy-requested" | "failed";
  updatedAt: string;
  runUrl: string;
}

// What the canary reports about the commit it runs, compared with the PR's latest commit.
// unpublished: no folder has the file or a commit in it, e.g. a Signup canary, or a canary whose deploy hasn't finished.
// lag: set when the canary isn't on the latest commit and CI's marker says why.
type CanaryCommit = { head: string; lag?: DeployLag } & (
  { version: string; isLatest: boolean } | { error: string; status?: number; unpublished?: boolean }
);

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

// Asked separately from PRS_QUERY so a token that can't read some of these (e.g. a fine-grained token without access to
// checks) still gets the list. PRs are looked up by repository and number: fine-grained tokens are refused `nodes(ids:)`.
function statusQuery(numbers: number[]): string {
  const prs = numbers.map((n) => `pr${n}: pullRequest(number: ${n}) { ...StatusFields }`).join("\n    ");
  return `
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    viewerDefaultMergeMethod
    ${prs}
  }
}
fragment StatusFields on PullRequest {
  id reviewDecision mergeable mergeStateStatus isMergeQueueEnabled
  mergeQueueEntry { position state }
  autoMergeRequest { enabledAt }
  viewerCanEnableAutoMerge viewerCanDisableAutoMerge
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}`;
}

// expectedHeadOid makes GitHub refuse when someone pushed since the list was loaded.
const MERGE_MUTATIONS: Record<MergeStep, string> = {
  merge: `
mutation($id: ID!, $head: GitObjectID!, $method: PullRequestMergeMethod!) {
  mergePullRequest(input: { pullRequestId: $id, expectedHeadOid: $head, mergeMethod: $method }) { clientMutationId }
}`,
  enqueue: `
mutation($id: ID!, $head: GitObjectID!) {
  enqueuePullRequest(input: { pullRequestId: $id, expectedHeadOid: $head }) { clientMutationId }
}`,
  enableAutoMerge: `
mutation($id: ID!, $head: GitObjectID!, $method: PullRequestMergeMethod!) {
  enablePullRequestAutoMerge(input: { pullRequestId: $id, expectedHeadOid: $head, mergeMethod: $method }) {
    clientMutationId
  }
}`,
  disableAutoMerge: `
mutation($id: ID!) {
  disablePullRequestAutoMerge(input: { pullRequestId: $id }) { clientMutationId }
}`,
};

// GitHub's own merge queue icon, from Octicons (MIT). It's black, so it always needs a tint.
const QUEUE_ICON = "git-merge-queue.svg";

const MERGE_STEPS: Record<MergeStep, { title: string; icon: Image.ImageLike; progress: string; done: string }> = {
  merge: { title: "Merge Pull Request", icon: Icon.Checkmark, progress: "Merging…", done: "Merged" },
  enqueue: {
    title: "Add to Merge Queue",
    icon: { source: QUEUE_ICON, tintColor: Color.PrimaryText },
    progress: "Adding to the merge queue…",
    done: "Added to the merge queue",
  },
  enableAutoMerge: {
    title: "Turn on Auto-Merge",
    icon: Icon.Bolt,
    progress: "Turning on auto-merge…",
    done: "Auto-merge is on",
  },
  disableAutoMerge: {
    title: "Turn off Auto-Merge",
    icon: Icon.BoltDisabled,
    progress: "Turning off auto-merge…",
    done: "Auto-merge is off",
  },
};

export default withAccessToken(github)(Command);

function Command() {
  const {
    repo,
    urlPrefix = "",
    extraUrlPrefix = "",
    checkCanaryCommit = true,
    versionPath = "",
    jiraUrl = "",
    slackChannel = "",
  } = getPreferenceValues<Preferences.Canaries>();
  const jiraBase = useMemo(() => toJiraBase(jiraUrl), [jiraUrl]);
  const {
    data,
    isLoading,
    error,
    mutate: mutatePrs,
  } = useCachedPromise(fetchPrs, [repo, { urlPrefix, extraUrlPrefix }]);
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
  const { data: commits, isLoading: commitsLoading } = useCachedPromise(fetchCanaryCommits, [targets, commitPath], {
    execute: Boolean(commitPath) && targets.length > 0,
    keepPreviousData: true,
  });

  const numbers = useMemo(() => prs.map((pr) => pr.number), [prs]);
  const {
    data: statusData,
    isLoading: statusesLoading,
    revalidate: revalidateStatuses,
  } = useCachedPromise(fetchStatuses, [repo, numbers], {
    execute: numbers.length > 0,
    keepPreviousData: true,
  });
  const statusError = statusesLoading ? undefined : statusData?.error;
  useEffect(() => {
    if (!statusError) return;
    showToast({
      style: Toast.Style.Failure,
      title: "Couldn't load PR status",
      message: statusError,
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
  }, [statusError]);

  async function onMergeStep(pr: PullRequest, shown: MergeStep) {
    try {
      const done = await runMergeStep(repo, pr, shown);
      if (done === "merge") {
        // Dropped from the list by hand: GitHub's search can still return the PR as open for a while after the merge.
        await mutatePrs(undefined, {
          optimisticUpdate: (list) => list?.filter((p) => p.number !== pr.number),
          shouldRevalidateAfter: false,
        });
        return;
      }
    } catch (e) {
      await showFailureToast(e, { title: `Couldn't ${MERGE_STEPS[shown].title.toLowerCase()}` });
    }
    revalidateStatuses();
  }

  return (
    <List isLoading={isLoading || commitsLoading || statusesLoading} searchBarPlaceholder="Filter my PRs…">
      {error ? (
        <List.EmptyView icon={Icon.ExclamationMark} title="Couldn't load pull requests" description={error.message} />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={isLoading ? "Loading pull requests…" : "No open pull requests"}
          description={isLoading ? undefined : `No open PRs authored by you in ${repo}`}
        />
      )}
      {prs.map((pr) => {
        const commit = commitPath ? currentCommit(pr, commits) : undefined;
        const mergeStep = nextMergeStep(pr, statusData?.statuses[pr.number]);
        return (
          <List.Item
            key={pr.number}
            title={pr.title}
            keywords={[pr.headRefName, String(pr.number), `#${pr.number}`, ...(pr.jiraKey ? [pr.jiraKey] : [])]}
            icon={pr.isDraft ? { source: Icon.Circle, tintColor: Color.SecondaryText } : Icon.CircleProgress100}
            // Raycast right-aligns accessories, so the canary tag goes last to stay in one column; the date and the
            // status tags vary in width.
            accessories={[
              { date: new Date(pr.updatedAt) },
              ...statusAccessories(statusData?.statuses[pr.number]),
              canaryAccessory(pr, commit),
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
                {commit?.lag && (
                  <Action.OpenInBrowser
                    title="Open Deploy Run"
                    icon={Icon.Hammer}
                    url={commit.lag.runUrl}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                  />
                )}
                {pr.extraUrl && (
                  <Action.OpenInBrowser
                    title="Open Extra Link"
                    icon={Icon.Link}
                    url={pr.extraUrl}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                  />
                )}
                {pr.jiraKey && (
                  // Shown without a Jira URL too, so the action is discoverable; it then points to the preference.
                  <Action
                    title={`Open ${pr.jiraKey} in Jira`}
                    icon={Icon.Ticket}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "j" }}
                    onAction={() => openJiraTicket(pr.jiraKey!, jiraBase)}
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
                <Action.CopyToClipboard
                  title="Copy Pull Request URL"
                  icon={Icon.Clipboard}
                  content={pr.url}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {/* Last, so they're never the second action: ⌘↵ runs that one. */}
                <ActionPanel.Section>
                  <Action
                    title="Request Review"
                    icon={Icon.SpeechBubble}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                    onAction={() => requestReview(pr, slackChannel)}
                  />
                  {mergeStep && (
                    <Action
                      title={MERGE_STEPS[mergeStep].title}
                      icon={MERGE_STEPS[mergeStep].icon}
                      // Only a merge can't be undone; a queued PR can still be taken out of the queue.
                      style={mergeStep === "merge" ? Action.Style.Destructive : Action.Style.Regular}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                      onAction={() => onMergeStep(pr, mergeStep)}
                    />
                  )}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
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

// Never throws: the PRs and canaries are still useful when the token can't read review, merge or CI state.
async function fetchStatuses(repo: string, numbers: number[]): Promise<PrStatuses> {
  const [owner, name] = repo.split("/");
  const statuses: Record<number, PrStatus> = {};
  const errors: GqlError[] = [];
  const batches: number[][] = [];
  for (let i = 0; i < numbers.length; i += STATUS_BATCH_SIZE) batches.push(numbers.slice(i, i + STATUS_BATCH_SIZE));
  const loadBatch = async (batch: number[]) => {
    try {
      const { data, errors: batchErrors } = await graphqlRaw<{
        repository: ({ viewerDefaultMergeMethod: MergeMethod } & Record<`pr${number}`, GqlStatus | null>) | null;
      }>(statusQuery(batch), { owner, name });
      errors.push(...batchErrors);
      for (const number of batch) {
        const pr = data.repository?.[`pr${number}`];
        if (!pr) continue;
        statuses[number] = {
          reviewDecision: pr.reviewDecision,
          mergeable: pr.mergeable,
          checkState: pr.commits?.nodes[0]?.commit.statusCheckRollup?.state ?? null,
          merge: {
            id: pr.id,
            mergeStateStatus: pr.mergeStateStatus,
            isMergeQueueEnabled: pr.isMergeQueueEnabled,
            mergeQueueEntry: pr.mergeQueueEntry,
            autoMergeRequest: pr.autoMergeRequest,
            viewerCanEnableAutoMerge: pr.viewerCanEnableAutoMerge,
            viewerCanDisableAutoMerge: pr.viewerCanDisableAutoMerge,
            method: data.repository!.viewerDefaultMergeMethod,
          },
        };
      }
    } catch (e) {
      errors.push({ message: e instanceof Error ? e.message : String(e) });
    }
  };
  await Promise.all(batches.map(loadBatch));
  return { statuses, error: errors.length ? describeErrors(errors) : undefined };
}

// What can be done to get the PR merged: GitHub refuses auto-merge on a PR that is ready, and merging one that isn't.
function nextMergeStep(pr: PullRequest, status?: PrStatus): MergeStep | undefined {
  const merge = status?.merge;
  if (!merge || merge.mergeQueueEntry) return undefined;
  if (merge.autoMergeRequest) return merge.viewerCanDisableAutoMerge ? "disableAutoMerge" : undefined;
  if (pr.isDraft) return undefined;
  if (["CLEAN", "HAS_HOOKS", "UNSTABLE"].includes(merge.mergeStateStatus)) {
    return merge.isMergeQueueEnabled ? "enqueue" : "merge";
  }
  return merge.viewerCanEnableAutoMerge ? "enableAutoMerge" : undefined;
}

// Returns the step that was done, or undefined when there was nothing to do or it was cancelled.
async function runMergeStep(repo: string, pr: PullRequest, shown: MergeStep): Promise<MergeStep | undefined> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Checking pull request…" });
  // Read again: the list may be out of date, and GitHub often answers UNKNOWN the first time it is asked.
  const { statuses, error } = await fetchStatuses(repo, [pr.number]);
  const status = statuses[pr.number];
  if (!status) throw new Error(error ?? "GitHub returned no status for this pull request");
  const step = nextMergeStep(pr, status);
  if (!step) {
    toast.style = Toast.Style.Failure;
    toast.title = status.merge?.mergeQueueEntry ? "Already in the merge queue" : "This can't be merged right now";
    return undefined;
  }
  const { title, progress, done } = MERGE_STEPS[step];
  if (step === "merge" || step === "enqueue" || step !== shown) {
    const unstable = status.merge!.mergeStateStatus === "UNSTABLE" ? "\n\nSome optional checks haven't passed." : "";
    const confirmed = await confirmAlert({
      title: `${title}?`,
      message: `#${pr.number} ${pr.title}${unstable}`,
      icon: MERGE_STEPS[step].icon,
      primaryAction: { title, style: step === "merge" ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
    });
    if (!confirmed) {
      await toast.hide();
      return undefined;
    }
  }
  toast.title = progress;
  const { id, method } = status.merge!;
  const variables: Record<MergeStep, Record<string, string>> = {
    merge: { id, head: pr.headRefOid, method },
    enqueue: { id, head: pr.headRefOid },
    enableAutoMerge: { id, head: pr.headRefOid, method },
    disableAutoMerge: { id },
  };
  await graphql(MERGE_MUTATIONS[step], variables[step]);
  toast.style = Toast.Style.Success;
  toast.title = done;
  toast.message = `#${pr.number}`;
  return step;
}

// Pull requests being posted right now, so pressing the shortcut twice doesn't post twice.
const postingReviews = new Set<number>();

async function requestReview(pr: PullRequest, slackChannel: string) {
  if (postingReviews.has(pr.number)) return;
  const channel = toSlackChannel(slackChannel);
  if (!channel) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Set the Slack Review Channel preference first",
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }
  postingReviews.add(pr.number);
  try {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Requesting review…" });
    await postToSlack(channel, toReviewMessage(pr));
    toast.style = Toast.Style.Success;
    toast.title = "Review requested";
    toast.message = `#${pr.number}`;
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't request a review" });
  } finally {
    postingReviews.delete(pr.number);
  }
}

function mergeAccessories(merge?: MergeInfo): List.Item.Accessory[] {
  if (merge?.mergeQueueEntry) {
    const { position, state } = merge.mergeQueueEntry;
    const blocked = state === "UNMERGEABLE";
    return [
      {
        icon: { source: QUEUE_ICON, tintColor: blocked ? Color.Red : Color.Yellow },
        tooltip: `In merge queue, position ${position}${blocked ? ": can't be merged" : ""}`,
      },
    ];
  }
  if (merge?.autoMergeRequest) {
    return [{ icon: { source: Icon.Bolt, tintColor: Color.Purple }, tooltip: "Auto-merge is on" }];
  }
  return [];
}

function statusAccessories(status?: PrStatus): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (!status) return accessories;
  accessories.push(...mergeAccessories(status.merge));
  // A queued PR already passed review and CI, so the queue icon says it all.
  if (status.merge?.mergeQueueEntry) return accessories;
  if (status.mergeable === "CONFLICTING") {
    accessories.push({
      tag: { value: "conflicts", color: Color.Red },
      tooltip: "Merge conflicts with the base branch",
    });
  }
  switch (status.checkState) {
    case "FAILURE":
    case "ERROR":
      accessories.push({ icon: { source: Icon.XMarkCircle, tintColor: Color.Red }, tooltip: "CI failed" });
      break;
    case "PENDING":
    case "EXPECTED":
      accessories.push({ icon: { source: Icon.Clock, tintColor: Color.Yellow }, tooltip: "CI running" });
      break;
    case "SUCCESS":
      accessories.push({ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "CI passed" });
      break;
  }
  // Last, so the review tag sits right next to the canary tag that follows.
  if (status.reviewDecision === "APPROVED") {
    accessories.push({ tag: { value: "approved", color: Color.Green }, tooltip: "Approved" });
  } else if (status.reviewDecision === "CHANGES_REQUESTED") {
    accessories.push({ tag: { value: "changes requested", color: Color.Orange }, tooltip: "Changes requested" });
  }
  return accessories;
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

    const folders = canaryFolders(canary);
    const signal = AbortSignal.timeout(VERSION_TIMEOUT_MS);
    const misses: string[] = [];
    let status: number | undefined;
    let unpublished = true;
    for (const [i, url] of urls.entries()) {
      const response = await fetch(url, { signal });
      status = response.ok ? undefined : response.status;
      unpublished &&= response.ok || status === 403 || status === 404;
      const version = response.ok ? findCommit(await response.text()) : undefined;
      if (version) {
        const isLatest = sameCommit(headRefOid, version);
        // The marker sits next to the file the commit came from.
        const lag = isLatest ? undefined : await fetchDeployLag(canary.origin, [folders[i]], headRefOid);
        return { head, version, isLatest, lag };
      }
      misses.push(`${url.pathname} ${response.ok ? "has no commit" : `responded ${response.status}`}`);
    }
    // The host root decides the status: deeper folders that don't exist often answer 403 on static hosting.
    return {
      head,
      error: `${canary.host}: ${misses.join(", ")}`,
      status,
      unpublished: unpublished && status !== 403,
      // A canary whose first deploy is still building has no commit anywhere yet.
      lag: await fetchDeployLag(canary.origin, folders, headRefOid),
    };
  } catch (e) {
    return { head, error: e instanceof Error ? e.message : String(e) };
  }
}

// Best effort: no marker, or one that can't be read, just means no explanation for the lag.
async function fetchDeployLag(origin: string, folders: string[], headRefOid: string): Promise<DeployLag | undefined> {
  try {
    const signal = AbortSignal.timeout(VERSION_TIMEOUT_MS);
    for (const folder of folders) {
      const response = await fetch(new URL(DEPLOY_MARKER, origin + folder), { signal });
      if (!response.ok) continue;
      // A server may answer a missing file with an HTML page; keep looking for the real marker higher up.
      const marker = parseJson(await response.text());
      if (isDeployMarker(marker)) return toDeployLag(marker, headRefOid, Date.now());
    }
  } catch {
    // Fall through: no explanation.
  }
  return undefined;
}

// The marker explains the lag only when it is about the PR's latest commit: one for an older push predates it.
function toDeployLag(marker: DeployMarker, headRefOid: string, now: number): DeployLag | undefined {
  if (!sameCommit(headRefOid, marker.sha)) return undefined;
  const age = now - Date.parse(marker.updatedAt);
  switch (marker.state) {
    case "building":
      return age > BUILD_STALE_MS ? undefined : { state: "building", runUrl: marker.runUrl };
    case "deploy-requested":
      return { state: age > DEPLOY_STALL_MS ? "stalled" : "deploying", runUrl: marker.runUrl };
    case "failed":
      return { state: "failed", runUrl: marker.runUrl };
  }
}

function isDeployMarker(value: unknown): value is DeployMarker {
  const m = value as Partial<DeployMarker> | null;
  return (
    typeof m?.sha === "string" &&
    COMMIT.test(m.sha) &&
    (m.state === "building" || m.state === "deploy-requested" || m.state === "failed") &&
    typeof m.updatedAt === "string" &&
    !Number.isNaN(Date.parse(m.updatedAt)) &&
    // Opened by the Open Deploy Run action, so only a GitHub Actions run gets through.
    typeof m.runUrl === "string" &&
    RUN_URL.test(m.runUrl)
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Either may be a short commit.
function sameCommit(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x.startsWith(y) || y.startsWith(x);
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

// Accepts a JSON object with the commit under a common key, a plain-text file that holds only the commit, or an HTML page
// that stamps it into a global, e.g. window.__cxVersion="d2e2463".
function findCommit(body: string): string | undefined {
  const text = body.trim();
  if (COMMIT.test(text)) return text;
  const stamped = text.match(STAMPED_COMMIT)?.[2];
  if (stamped) return stamped;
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
// A result for an earlier commit of this PR is stale until the check reruns.
function currentCommit(pr: PullRequest, commits?: Record<number, CanaryCommit>): CanaryCommit | undefined {
  const commit = commits?.[pr.number];
  return commit?.head === pr.headRefOid.slice(0, 7) ? commit : undefined;
}

const LAG_TAGS: Record<DeployState, { value: string; color: Color; why: string }> = {
  building: { value: "canary building", color: Color.Yellow, why: "CI is building it" },
  deploying: { value: "canary deploying", color: Color.Yellow, why: "it's built and deploying" },
  stalled: { value: "canary stalled", color: Color.Orange, why: "its deploy was requested over 30 minutes ago" },
  failed: { value: "canary failed", color: Color.Red, why: "its build or deploy failed" },
};

function canaryAccessory({ canaryUrl }: PullRequest, commit?: CanaryCommit): List.Item.Accessory {
  if (!canaryUrl) return { tag: { value: "no canary", color: Color.SecondaryText } };
  if (!commit) return { tag: { value: "canary", color: Color.Green } };
  if (commit.lag) {
    const { value, color, why } = LAG_TAGS[commit.lag.state];
    const runs = "version" in commit ? `Canary runs ${commit.version}` : "The canary has no commit yet";
    return {
      tag: { value, color },
      tooltip: `${runs}; the latest commit ${commit.head} isn't live: ${why}. ⌘⇧D opens the run.`,
    };
  }
  if ("error" in commit && commit.unpublished) {
    return {
      tag: { value: "canary", color: Color.SecondaryText },
      tooltip: `This canary doesn't publish its commit: ${commit.error}`,
    };
  }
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
      `Signed in as ${data.viewer.login} (${tokenType}), but ${repo} is not visible. Check the repository name, and that the organization approved Raycast's GitHub OAuth app (or set a Personal Access Token in preferences).${errors.length ? ` GitHub said: ${describeErrors(errors)}` : ""}`,
    );
  }
  return data.viewer.login;
}

async function graphqlRaw<T>(
  query: string,
  variables: Record<string, string | null> = {},
): Promise<{ data: T; errors: GqlError[] }> {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${getAccessToken().token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
  const json = (await response.json()) as { data?: T; errors?: GqlError[] };
  const errors = json.errors ?? [];
  if (!json.data) throw new Error(describeErrors(errors) || "GitHub API returned no data");
  return { data: json.data, errors };
}

// GitHub repeats the same error once per affected node, e.g. per pull request. Collapses them and names the fields it
// refused, e.g. "repository.pullRequest.commits.nodes.commit.statusCheckRollup".
function describeErrors(errors: GqlError[]): string {
  const messages = [...new Set(errors.map((e) => e.message))].join("; ");
  const fields = [
    ...new Set(
      errors
        .map((e) =>
          (e.path ?? [])
            .filter((p): p is string => typeof p === "string")
            .map((p) => (/^pr\d+$/.test(p) ? "pullRequest" : p))
            .join("."),
        )
        .filter(Boolean),
    ),
  ];
  return fields.length ? `${messages} (field: ${fields.join(", ")})` : messages;
}

async function graphql<T>(query: string, variables: Record<string, string | null> = {}): Promise<T> {
  const { data, errors } = await graphqlRaw<T>(query, variables);
  if (errors.length) throw new Error(describeErrors(errors));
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
    jiraKey: findJiraKey(pr.title, pr.headRefName),
    canaryUrl: matchers.urlPrefix ? findPrefixedUrl(body, matchers.urlPrefix) : findCanaryUrl(body, pr.number),
    extraUrl: matchers.extraUrlPrefix ? findPrefixedUrl(body, matchers.extraUrlPrefix) : undefined,
  };
}

// The first URL deployed for this PR: its path or host starts with pr-<number>, e.g. "https://dashboard…/pr-123/login"
// or "https://pr-123.preview…". CI lists the main canary first. This also rules out GitHub links and the
// previews of other PRs that a description may mention.
function findCanaryUrl(body: string, number: number): string | undefined {
  const name = `pr-${number}`;
  return body.match(URL_PATTERN)?.find((url) => {
    try {
      const { hostname, pathname } = new URL(url);
      return pathname.split("/")[1]?.toLowerCase() === name || hostname.split(".")[0] === name;
    } catch {
      return false;
    }
  });
}

function findPrefixedUrl(body: string, prefix: string): string | undefined {
  return body.match(URL_PATTERN)?.find((url) => url.startsWith(prefix));
}

// Accepts the site with or without https://, and a pasted ticket link: "coralogix.atlassian.net/browse/CX-1/" →
// "https://coralogix.atlassian.net". Keeps a path before /browse, for Jira servers hosted under one.
function toJiraBase(jiraUrl: string): { base?: string; error?: string } {
  const text = jiraUrl.trim();
  if (!text) return { error: "Set the Jira URL preference first" };
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol)) throw new Error("not a web address");
    const path = url.pathname.replace(/\/browse(\/.*)?$/i, "").replace(/\/+$/, "");
    return { base: url.origin + path };
  } catch {
    return { error: `The Jira URL preference isn't a web address: ${text}` };
  }
}

async function openJiraTicket(key: string, jira: { base?: string; error?: string }) {
  if (!jira.base) {
    await showToast({
      style: Toast.Style.Failure,
      title: jira.error ?? "Set the Jira URL preference first",
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }
  const url = `${jira.base}/browse/${encodeURIComponent(key)}`;
  try {
    await open(url);
    await closeMainWindow();
  } catch (e) {
    await showFailureToast(e, { title: `Couldn't open ${url}` });
  }
}

// The title is checked as written ("[CX-123] …"); the branch case-insensitively, since branches are often lowercase.
function findJiraKey(title: string, branch: string): string | undefined {
  return title.match(JIRA_KEY)?.[1] ?? branch.toUpperCase().match(JIRA_KEY)?.[1];
}
