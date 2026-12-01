import { useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  type LaunchProps,
  List,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { SessionUtilitySection, buildPostPreviewMarkdown, openAccountSessionCommand } from "./components/CommonActions";
import { PostThreadView } from "./components/PostThreadView";
import { SubredditFeedView } from "./components/SubredditFeedView";
import { SubredditInfoView } from "./components/SubredditInfoView";
import { UserProfileView } from "./components/UserProfileView";
import { getRedditClient } from "./lib/client";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  getErrorMessage,
  modShortcut,
  sanitizeUserMarkdown,
} from "./lib/format";
import { subscribeSessionChanges } from "./lib/session-store";
import type { ExtensionPreferences, RedditPost, RedditSubreddit, SearchSort, TimeRange } from "./lib/types";
import { normalizeSubreddit } from "./lib/urls";

type SearchFilterMode =
  | "posts:relevance:all"
  | "posts:relevance:week"
  | "posts:relevance:month"
  | "posts:top:week"
  | "posts:top:month"
  | "posts:top:year"
  | "posts:top:all"
  | "posts:new:all"
  | "subreddits";

const SEARCH_MODES: Array<{ title: string; value: SearchFilterMode }> = [
  { title: "Posts · Relevance (All Time)", value: "posts:relevance:all" },
  { title: "Posts · Relevance (Past Week)", value: "posts:relevance:week" },
  { title: "Posts · Relevance (Past Month)", value: "posts:relevance:month" },
  { title: "Posts · Top (Past Week)", value: "posts:top:week" },
  { title: "Posts · Top (Past Month)", value: "posts:top:month" },
  { title: "Posts · Top (Past Year)", value: "posts:top:year" },
  { title: "Posts · Top (All Time)", value: "posts:top:all" },
  { title: "Posts · Newest", value: "posts:new:all" },
  { title: "Subreddits (Lookup & Search)", value: "subreddits" },
];

interface ScopeFormValues {
  subreddit: string;
}

function ScopeSubredditForm({
  initialSubreddit,
  onSave,
}: {
  initialSubreddit: string;
  onSave: (subreddit: string) => void;
}) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps } = useForm<ScopeFormValues>({
    initialValues: { subreddit: initialSubreddit },
    onSubmit: (values) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const trimmed = values.subreddit.trim();
        if (!trimmed) {
          onSave("");
          pop();
          return;
        }
        const normalized = normalizeSubreddit(trimmed, { allowMulti: false });
        onSave(normalized);
        pop();
      } catch (err) {
        void showFailureToast(err, { title: "Invalid subreddit" });
      } finally {
        submittingRef.current = false;
      }
    },
  });

  return (
    <Form
      navigationTitle="Scope Search to Subreddit"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Scope" icon={Icon.Filter} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.subreddit}
        title="Subreddit"
        placeholder="programming (leave empty to search all of Reddit)"
        info="Restrict post searches to one subreddit. You can also type r/name followed by your query directly in the search bar."
        autoFocus
      />
    </Form>
  );
}

function parseMode(mode: SearchFilterMode): {
  isSubredditMode: boolean;
  sort: SearchSort;
  timeRange: TimeRange;
} {
  if (mode === "subreddits") {
    return { isSubredditMode: true, sort: "relevance", timeRange: "all" };
  }
  const [, sort, t] = mode.split(":");
  return {
    isSubredditMode: false,
    sort: sort as SearchSort,
    timeRange: t as TimeRange,
  };
}

/** Splits optional inline `r/<subreddit> <query>` prefix from the user's search input. */
function parseInlineSubredditPrefix(raw: string): { inlineSub?: string; query: string } {
  const trimmed = raw.trim();
  const m = trimmed.match(/^\/?r\/([A-Za-z0-9_]{2,50})\s+(.+)$/i);
  if (m) {
    return { inlineSub: m[1], query: m[2].trim() };
  }
  return { query: trimmed };
}

function buildSubredditPreviewMarkdown(sub: RedditSubreddit): string {
  const blocks: string[] = [`## ${escapeMarkdownText(sub.prefixed)}`];
  if (sub.title && sub.title.toLowerCase() !== sub.name.toLowerCase()) {
    blocks.push(`**${escapeMarkdownText(sub.title)}**`);
  }
  if (sub.publicDescription) {
    blocks.push(sanitizeUserMarkdown(sub.publicDescription));
  }
  const rows: Array<[string, string]> = [
    ["Subscribers", sub.subscribers !== undefined ? sub.subscribers.toLocaleString("en-US") : "Unknown"],
    ["Active Users", sub.activeUsers !== undefined ? sub.activeUsers.toLocaleString("en-US") : "Unknown"],
    ["NSFW / 18+", sub.nsfw ? "Yes" : "No"],
  ];
  blocks.push(buildKeyValueTable(rows, "Community", "Details"));
  return blocks.join("\n\n");
}

export default function SearchRedditCommand(props: LaunchProps) {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const showNsfw = Boolean(prefs.showNsfw);

  const [searchText, setSearchText] = useState(props.fallbackText ?? "");
  const [mode, setMode] = useState<SearchFilterMode>("posts:relevance:all");
  const [scopedSubreddit, setScopedSubreddit] = useState("");
  const [showDetail, setShowDetail] = useState(true);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  const postsAbortable = useRef<AbortController | undefined>(undefined);
  const subsAbortable = useRef<AbortController | undefined>(undefined);
  const autoAbortable = useRef<AbortController | undefined>(undefined);
  const popularAbortable = useRef<AbortController | undefined>(undefined);

  useEffect(() => subscribeSessionChanges(() => setSessionEpoch((prev) => prev + 1)), []);

  const { isSubredditMode, sort, timeRange } = parseMode(mode);
  const parsedInput = useMemo(() => parseInlineSubredditPrefix(searchText), [searchText]);
  const effectiveSubreddit = parsedInput.inlineSub || scopedSubreddit || undefined;
  const effectiveQuery = isSubredditMode ? searchText.trim().replace(/^\/?r\//i, "") : parsedInput.query;
  const hasQuery = effectiveQuery.length > 0;
  const postsKey = `${effectiveQuery}:${effectiveSubreddit ?? ""}:${sort}:${timeRange}:${showNsfw}:${sessionEpoch}`;
  const activePostsKeyRef = useRef(postsKey);
  const [postsErrorState, setPostsErrorState] = useState<{ key: string; error: Error } | null>(null);

  const subsKey = `${effectiveQuery}:${showNsfw}:${sessionEpoch}`;
  const activeSubsKeyRef = useRef(subsKey);
  const [subsErrorState, setSubsErrorState] = useState<{ key: string; error: Error } | null>(null);

  // Primary paginated post search
  const {
    data: postResults,
    isLoading: isPostsLoading,
    error: basePostsError,
    pagination: postsPagination,
    revalidate: revalidatePosts,
  } = usePromise(
    (
      qArg: string,
      subArg: string | undefined,
      sortArg: SearchSort,
      timeArg: TimeRange,
      nsfwArg: boolean,
      epochArg: number,
    ) =>
      async (options: { cursor?: string }) => {
        activePostsKeyRef.current = `${qArg}:${subArg ?? ""}:${sortArg}:${timeArg}:${nsfwArg}:${epochArg}`;
        if (!qArg) return { data: [] as RedditPost[], hasMore: false };
        const page = await getRedditClient().searchPosts({
          query: qArg,
          subreddit: subArg,
          sort: sortArg,
          timeRange: timeArg,
          limit: 25,
          after: options.cursor,
          includeNsfw: nsfwArg,
          signal: postsAbortable.current?.signal,
        });
        return { data: page.items, hasMore: page.hasMore, cursor: page.after };
      },
    [effectiveQuery, effectiveSubreddit, sort, timeRange, showNsfw, sessionEpoch],
    {
      abortable: postsAbortable,
      execute: hasQuery && !isSubredditMode,
      failureToastOptions: { title: "Failed to search Reddit posts" },
      onData: () => {
        setPostsErrorState(null);
      },
    },
  );

  // Primary paginated subreddit search
  const {
    data: subResults,
    isLoading: isSubsLoading,
    error: baseSubsError,
    pagination: subsPagination,
    revalidate: revalidateSubs,
  } = usePromise(
    (qArg: string, nsfwArg: boolean, epochArg: number) => async (options: { cursor?: string }) => {
      activeSubsKeyRef.current = `${qArg}:${nsfwArg}:${epochArg}`;
      if (!qArg) return { data: [] as RedditSubreddit[], hasMore: false };
      const page = await getRedditClient().searchSubreddits({
        query: qArg,
        limit: 20,
        after: options.cursor,
        includeNsfw: nsfwArg,
        signal: subsAbortable.current?.signal,
      });
      return { data: page.items, hasMore: page.hasMore, cursor: page.after };
    },
    [effectiveQuery, showNsfw, sessionEpoch],
    {
      abortable: subsAbortable,
      execute: hasQuery && isSubredditMode,
      failureToastOptions: { title: "Failed to search subreddits" },
      onData: () => {
        setSubsErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (basePostsError) {
      setPostsErrorState({ key: activePostsKeyRef.current, error: basePostsError });
    }
  }, [basePostsError]);

  useEffect(() => {
    if (baseSubsError) {
      setSubsErrorState({ key: activeSubsKeyRef.current, error: baseSubsError });
    }
  }, [baseSubsError]);

  const postsError = postsErrorState?.key === postsKey ? postsErrorState.error : undefined;
  const subsError = subsErrorState?.key === subsKey ? subsErrorState.error : undefined;

  // Secondary silent subreddit autocomplete when searching posts without a subreddit scope
  const { data: autocompleteSubs } = usePromise(
    async (qArg: string, nsfwArg: boolean, _epoch: number) => {
      void _epoch;
      if (!qArg || qArg.length < 2) return [];
      return getRedditClient().autocompleteSubreddits({
        query: qArg.replace(/^\/?r\//i, ""),
        limit: 4,
        includeNsfw: nsfwArg,
        signal: autoAbortable.current?.signal,
      });
    },
    [effectiveQuery, showNsfw, sessionEpoch],
    {
      abortable: autoAbortable,
      execute: hasQuery && !effectiveSubreddit && !effectiveQuery.includes(" "),
      onError: () => {},
    },
  );

  // Popular subreddits discovery when search bar is empty
  const {
    data: popularSubs,
    isLoading: isPopularLoading,
    error: popularError,
    revalidate: revalidatePopular,
  } = usePromise(
    async (nsfwArg: boolean, _epoch: number) => {
      void _epoch;
      return getRedditClient().getPopularSubreddits({
        limit: 15,
        includeNsfw: nsfwArg,
        signal: popularAbortable.current?.signal,
      });
    },
    [showNsfw, sessionEpoch],
    {
      abortable: popularAbortable,
      execute: !hasQuery,
      failureToastOptions: { title: "Failed to load popular subreddits" },
    },
  );

  const posts: RedditPost[] = hasQuery && !isSubredditMode ? (postResults ?? []) : [];
  const subreddits: RedditSubreddit[] = useMemo(() => {
    if (!hasQuery) return popularSubs ?? [];
    if (isSubredditMode) {
      const merged: RedditSubreddit[] = [];
      const seen = new Set<string>();
      for (const s of [...(autocompleteSubs ?? []), ...(subResults ?? [])]) {
        const key = s.name.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(s);
        }
      }
      return merged;
    }
    return autocompleteSubs ?? [];
  }, [hasQuery, isSubredditMode, popularSubs, autocompleteSubs, subResults]);

  const activeError = !hasQuery ? popularError : isSubredditMode ? subsError : postsError;
  const isLoading = !hasQuery ? isPopularLoading : isSubredditMode ? isSubsLoading : isPostsLoading;
  const hasAnyItems = posts.length > 0 || subreddits.length > 0;

  function handleRefresh() {
    if (!hasQuery) void revalidatePopular();
    else if (isSubredditMode) void revalidateSubs();
    else void revalidatePosts();
  }

  const scopeActions = (
    <ActionPanel.Section title="Search Scope">
      <Action.Push
        title={scopedSubreddit ? `Change Subreddit Scope (r/${scopedSubreddit})` : "Scope Search to Subreddit"}
        icon={Icon.Filter}
        shortcut={modShortcut(["shift"], "f")}
        target={<ScopeSubredditForm initialSubreddit={scopedSubreddit} onSave={setScopedSubreddit} />}
      />
      {scopedSubreddit ? (
        <Action
          title="Clear Subreddit Scope"
          icon={Icon.XMarkCircle}
          shortcut={modShortcut(["shift"], "x")}
          onAction={() => setScopedSubreddit("")}
        />
      ) : null}
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && hasAnyItems}
      filtering={false}
      throttle={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      pagination={hasQuery ? (isSubredditMode ? subsPagination : postsPagination) : undefined}
      searchBarPlaceholder={
        scopedSubreddit ? `Search in r/${scopedSubreddit}...` : "Search Reddit posts or type r/subreddit query..."
      }
      searchBarAccessory={
        <List.Dropdown tooltip="Search Filter" value={mode} onChange={(val) => setMode(val as SearchFilterMode)}>
          {SEARCH_MODES.map((m) => (
            <List.Dropdown.Item key={m.value} title={m.title} value={m.value} />
          ))}
        </List.Dropdown>
      }
    >
      {activeError && !hasAnyItems ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Search Failed"
          description={getErrorMessage(activeError)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <Action title="Manage Account & Session" icon={Icon.PersonCircle} onAction={openAccountSessionCommand} />
              {scopeActions}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : !isLoading && !hasAnyItems ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={hasQuery ? "No Matching Results" : "Search Reddit"}
          description={
            hasQuery
              ? `No results found for "${effectiveQuery}"${effectiveSubreddit ? ` in r/${effectiveSubreddit}` : ""}.`
              : "Type a search query, or prefix with r/subreddit (e.g. r/rust async) to scope your search."
          }
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              {scopeActions}
              <SessionUtilitySection />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {subreddits.length > 0 ? (
            <List.Section
              title={!hasQuery ? "Popular Subreddits" : isSubredditMode ? "Subreddits" : "Matching Communities"}
              subtitle={`${subreddits.length} communities`}
            >
              {subreddits.map((sub) => (
                <List.Item
                  key={`sub-${sub.name.toLowerCase()}`}
                  icon={sub.icon ? { source: sub.icon } : Icon.Globe}
                  title={sub.prefixed}
                  subtitle={sub.title && sub.title.toLowerCase() !== sub.name.toLowerCase() ? sub.title : undefined}
                  accessories={[
                    ...(sub.nsfw ? [{ tag: { value: "NSFW", color: Color.Red } }] : []),
                    ...(sub.subscribers !== undefined ? [{ text: `${formatScore(sub.subscribers)} members` }] : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildSubredditPreviewMarkdown(sub)} />}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title={`Browse ${sub.prefixed}`}
                        icon={Icon.List}
                        target={<SubredditFeedView pushedSubreddit={sub.name} />}
                      />
                      <Action.OpenInBrowser title="Open Subreddit in Browser" url={sub.url} />
                      <ActionPanel.Section title="Community">
                        <Action.Push
                          title="Inspect Subreddit Info"
                          icon={Icon.Info}
                          target={<SubredditInfoView subreddit={sub.name} />}
                        />
                        <Action
                          title={`Search Inside ${sub.prefixed}`}
                          icon={Icon.MagnifyingGlass}
                          shortcut={modShortcut(["shift"], "s")}
                          onAction={() => {
                            setScopedSubreddit(sub.name);
                            setMode("posts:relevance:all");
                          }}
                        />
                        <Action
                          title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "p")}
                          onAction={() => setShowDetail((prev) => !prev)}
                        />
                        <Action.CopyToClipboard
                          title="Copy Subreddit URL"
                          content={sub.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      {scopeActions}
                      <SessionUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ) : null}

          {posts.length > 0 ? (
            <List.Section
              title={effectiveSubreddit ? `Posts in r/${effectiveSubreddit}` : "Posts"}
              subtitle={`${posts.length} results`}
            >
              {posts.map((post, idx) => (
                <List.Item
                  key={`${post.fullname}-${idx}`}
                  icon={post.images && post.images.length > 0 ? Icon.Image : post.url ? Icon.Link : Icon.Document}
                  title={post.title}
                  subtitle={`r/${post.subreddit}`}
                  accessories={
                    showDetail
                      ? [
                          ...(post.nsfw ? [{ tag: { value: "NSFW", color: Color.Red } }] : []),
                          { text: formatScore(post.score) },
                        ]
                      : [
                          ...(post.nsfw ? [{ tag: { value: "NSFW", color: Color.Red } }] : []),
                          { text: `${formatScore(post.score)} pts` },
                          { icon: Icon.SpeechBubble, text: String(post.numComments) },
                          ...(post.createdAt ? [{ text: formatRelativeTime(post.createdAt) }] : []),
                        ]
                  }
                  detail={
                    <List.Item.Detail
                      markdown={buildPostPreviewMarkdown(post)}
                      metadata={
                        <List.Item.Detail.Metadata>
                          <List.Item.Detail.Metadata.Label title="Subreddit" text={`r/${post.subreddit}`} />
                          <List.Item.Detail.Metadata.Label title="Author" text={`u/${post.author}`} />
                          <List.Item.Detail.Metadata.Label title="Score" text={`${formatScore(post.score)} pts`} />
                          <List.Item.Detail.Metadata.Label title="Comments" text={String(post.numComments)} />
                          {post.createdAt ? (
                            <List.Item.Detail.Metadata.Label title="Posted" text={formatRelativeTime(post.createdAt)} />
                          ) : null}
                          {post.flair ? <List.Item.Detail.Metadata.Label title="Flair" text={post.flair} /> : null}
                        </List.Item.Detail.Metadata>
                      }
                    />
                  }
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Read Post & Comments"
                        icon={Icon.Book}
                        target={<PostThreadView postRef={post.fullname} initialPost={post} />}
                      />
                      <Action.OpenInBrowser title="Open in Browser" url={post.permalink} />
                      <ActionPanel.Section title="Navigate & Copy">
                        {post.url ? <Action.OpenInBrowser title="Open Link URL" url={post.url} /> : null}
                        <Action.Push
                          title="Browse Subreddit"
                          icon={Icon.List}
                          target={<SubredditFeedView pushedSubreddit={post.subreddit} />}
                        />
                        {post.author !== "[deleted]" ? (
                          <Action.Push
                            title="View Author Profile"
                            icon={Icon.Person}
                            target={<UserProfileView username={post.author} />}
                          />
                        ) : null}
                        <Action
                          title={showDetail ? "Hide Detail Preview" : "Show Detail Preview"}
                          icon={Icon.Sidebar}
                          shortcut={modShortcut(["shift"], "p")}
                          onAction={() => setShowDetail((prev) => !prev)}
                        />
                        <Action.CopyToClipboard
                          title="Copy Post Link"
                          content={post.permalink}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      {scopeActions}
                      <SessionUtilitySection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
