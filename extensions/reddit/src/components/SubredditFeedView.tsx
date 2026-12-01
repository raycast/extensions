import { useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm, usePromise } from "@raycast/utils";
import { getRedditClient } from "../lib/client";
import { formatRelativeTime, formatScore, getErrorMessage, modShortcut, parsePinnedSubreddits } from "../lib/format";
import { subscribeSessionChanges } from "../lib/session-store";
import type { ExtensionPreferences, FeedSort, RedditPost, TimeRange } from "../lib/types";
import { normalizeSubreddit } from "../lib/urls";
import { SessionUtilitySection, buildPostPreviewMarkdown, openAccountSessionCommand } from "./CommonActions";
import { PostThreadView } from "./PostThreadView";
import { ReplyCommentForm } from "./ReplyCommentForm";
import { SubredditInfoView } from "./SubredditInfoView";
import { UserProfileView } from "./UserProfileView";

interface JumpSubredditValues {
  subreddit: string;
}

function JumpSubredditForm({ onSelect }: { onSelect: (subreddit: string) => void }) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps } = useForm<JumpSubredditValues>({
    onSubmit: (values) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const normalized = normalizeSubreddit(values.subreddit, { allowMulti: true });
        onSelect(normalized);
        pop();
      } catch (err) {
        void showFailureToast(err, { title: "Invalid subreddit" });
      } finally {
        submittingRef.current = false;
      }
    },
    validation: {
      subreddit: FormValidation.Required,
    },
  });

  return (
    <Form
      navigationTitle="Open Subreddit"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open Subreddit" icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.subreddit}
        title="Subreddit"
        placeholder="programming, r/rust, or rust+typescript"
        info="Enter a subreddit name, r/name, multi-subreddit (a+b), or Reddit URL."
        autoFocus
      />
    </Form>
  );
}

type SortSelection = "hot" | "new" | "rising" | "top:day" | "top:week" | "top:month" | "top:year" | "top:all";

const SORT_ITEMS: Array<{ title: string; value: SortSelection }> = [
  { title: "Hot", value: "hot" },
  { title: "New", value: "new" },
  { title: "Rising", value: "rising" },
  { title: "Top · Today", value: "top:day" },
  { title: "Top · Past Week", value: "top:week" },
  { title: "Top · Past Month", value: "top:month" },
  { title: "Top · Past Year", value: "top:year" },
  { title: "Top · All Time", value: "top:all" },
];

function parseSortSelection(sel: SortSelection): { sort: FeedSort; timeRange?: TimeRange; label: string } {
  if (sel.startsWith("top:")) {
    const t = sel.slice(4) as TimeRange;
    const labels: Record<TimeRange, string> = {
      hour: "Top (Hour)",
      day: "Top (Today)",
      week: "Top (Week)",
      month: "Top (Month)",
      year: "Top (Year)",
      all: "Top (All Time)",
    };
    return { sort: "top", timeRange: t, label: labels[t] };
  }
  const sort = sel as FeedSort;
  return { sort, label: sort.charAt(0).toUpperCase() + sort.slice(1) };
}

function getFeedDisplayTitle(target: string): string {
  const lower = target.toLowerCase();
  if (lower === "home") return "Home";
  if (lower === "popular") return "Popular";
  if (lower === "all") return "All";
  return `r/${target}`;
}

export interface SubredditFeedViewProps {
  /** When set, renders as a pushed subreddit screen with a navigationTitle. Omit for root Browse Feed. */
  pushedSubreddit?: string;
  initialFallbackText?: string;
}

/**
 * Reusable Reddit Feed browser.
 * Used as the root view for `browse-feed` (no navigationTitle) and as a pushed screen for a specific subreddit.
 */
export function SubredditFeedView({ pushedSubreddit, initialFallbackText }: SubredditFeedViewProps) {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const showNsfw = Boolean(prefs.showNsfw);
  const pinnedSubs = useMemo(
    () => parsePinnedSubreddits(prefs.pinnedSubreddits, ["programming", "technology", "news", "worldnews"]),
    [prefs.pinnedSubreddits],
  );

  const defaultSortSel: SortSelection =
    prefs.defaultSort === "new"
      ? "new"
      : prefs.defaultSort === "rising"
        ? "rising"
        : prefs.defaultSort === "top"
          ? "top:day"
          : "hot";

  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [selectedFeed, setSelectedFeed] = useState<string>(() => {
    if (pushedSubreddit) return pushedSubreddit;
    if (prefs.defaultFeed && prefs.defaultFeed !== "auto") return prefs.defaultFeed;
    return "auto";
  });
  const [customSubs, setCustomSubs] = useState<string[]>([]);
  const [sortSel, setSortSel] = useState<SortSelection>(defaultSortSel);
  const [showDetail, setShowDetail] = useState(true);
  const [searchText, setSearchText] = useState(initialFallbackText ?? "");
  const [voteOverrides, setVoteOverrides] = useState<Record<string, "up" | "down" | "none">>({});
  const [savedOverrides, setSavedOverrides] = useState<Record<string, boolean>>({});

  const sessionAbortable = useRef<AbortController | undefined>(undefined);
  const feedAbortable = useRef<AbortController | undefined>(undefined);
  const subsAbortable = useRef<AbortController | undefined>(undefined);

  useEffect(() => subscribeSessionChanges(() => setSessionEpoch((prev) => prev + 1)), []);

  // Resolve initial auth status locally (zero network calls)
  const { data: authInfo, isLoading: isAuthLoading } = usePromise(
    async (_epoch: number) => {
      void _epoch;
      const client = getRedditClient();
      await client.syncSession(sessionAbortable.current?.signal);
      return {
        authenticated: client.hasAuthenticatedCredentials(),
        username: client.getCachedUsername(),
      };
    },
    [sessionEpoch],
    {
      abortable: sessionAbortable,
      onError: () => {},
    },
  );

  const authenticated = Boolean(authInfo?.authenticated);

  // Secondary non-critical fetch: load subscribed subreddits for the root feed selector dropdown when signed in
  const { data: subscribedList } = usePromise(
    async (isSignedIn: boolean, _epoch: number) => {
      void _epoch;
      if (!isSignedIn || Boolean(pushedSubreddit)) return [];
      const res = await getRedditClient().getSubscriptions({ limit: 50, signal: subsAbortable.current?.signal });
      return res.items.map((s) => s.name);
    },
    [authenticated, sessionEpoch],
    {
      abortable: subsAbortable,
      execute: authenticated && !pushedSubreddit,
      onError: () => {},
    },
  );

  const resolvedTarget = useMemo(() => {
    if (pushedSubreddit) return pushedSubreddit;
    if (selectedFeed === "auto") {
      return authenticated ? "home" : "popular";
    }
    return selectedFeed;
  }, [pushedSubreddit, selectedFeed, authenticated]);

  const { sort, timeRange, label: sortLabel } = parseSortSelection(sortSel);
  const feedKey = `${resolvedTarget}:${sort}:${timeRange ?? ""}:${showNsfw}:${sessionEpoch}`;
  const activeFeedKeyRef = useRef(feedKey);
  const [feedErrorState, setFeedErrorState] = useState<{ key: string; error: Error } | null>(null);

  const {
    data: posts,
    isLoading: isFeedLoading,
    error: baseFeedError,
    pagination,
    revalidate,
  } = usePromise(
    (targetArg: string, sortArg: FeedSort, timeArg: TimeRange | undefined, nsfwArg: boolean, epochArg: number) =>
      async (options: { cursor?: string }) => {
        activeFeedKeyRef.current = `${targetArg}:${sortArg}:${timeArg ?? ""}:${nsfwArg}:${epochArg}`;
        const page = await getRedditClient().getFeed({
          target: targetArg,
          sort: sortArg,
          timeRange: timeArg,
          limit: 25,
          after: options.cursor,
          includeNsfw: nsfwArg,
          signal: feedAbortable.current?.signal,
        });
        return {
          data: page.items,
          hasMore: page.hasMore,
          cursor: page.after,
        };
      },
    [resolvedTarget, sort, timeRange, showNsfw, sessionEpoch],
    {
      abortable: feedAbortable,
      execute: !isAuthLoading,
      failureToastOptions: { title: `Failed to load ${getFeedDisplayTitle(resolvedTarget)}` },
      onData: () => {
        setFeedErrorState(null);
      },
    },
  );

  useEffect(() => {
    if (baseFeedError) {
      setFeedErrorState({ key: activeFeedKeyRef.current, error: baseFeedError });
    }
  }, [baseFeedError]);

  const feedError = feedErrorState?.key === feedKey ? feedErrorState.error : undefined;
  const items: RedditPost[] = posts ?? [];
  const isLoading = isAuthLoading || isFeedLoading;

  // Detect if user typed `r/something` in search bar to offer a quick jump row
  const quickSubMatch = useMemo(() => {
    const m = searchText.trim().match(/^\/?r\/([A-Za-z0-9_+]{2,50})$/i);
    if (!m) return null;
    try {
      return normalizeSubreddit(m[1], { allowMulti: true });
    } catch {
      return null;
    }
  }, [searchText]);

  function openCustomSubreddit(subName: string) {
    setCustomSubs((prev) => (prev.some((s) => s.toLowerCase() === subName.toLowerCase()) ? prev : [subName, ...prev]));
    setSelectedFeed(subName);
    setSearchText("");
  }

  function getEffectiveVote(post: RedditPost): "up" | "down" | undefined {
    const override = voteOverrides[post.fullname];
    if (override === "none") return undefined;
    if (override) return override;
    return post.voted;
  }

  function getEffectiveSaved(post: RedditPost): boolean {
    return post.fullname in savedOverrides ? savedOverrides[post.fullname] : Boolean(post.saved);
  }

  async function handleVote(post: RedditPost, desired: "up" | "down") {
    const current = getEffectiveVote(post);
    const nextDir: 1 | -1 | 0 = current === desired ? 0 : desired === "up" ? 1 : -1;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating vote..." });
    try {
      await getRedditClient().vote(post.fullname, nextDir);
      setVoteOverrides((prev) => ({
        ...prev,
        [post.fullname]: nextDir === 1 ? "up" : nextDir === -1 ? "down" : "none",
      }));
      toast.style = Toast.Style.Success;
      toast.title = nextDir === 1 ? "Upvoted" : nextDir === -1 ? "Downvoted" : "Vote cleared";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to vote" });
    }
  }

  async function handleToggleSave(post: RedditPost) {
    const current = getEffectiveSaved(post);
    const nextSaved = !current;
    const toast = await showToast({ style: Toast.Style.Animated, title: nextSaved ? "Saving..." : "Unsaving..." });
    try {
      await getRedditClient().setSaved(post.fullname, nextSaved);
      setSavedOverrides((prev) => ({ ...prev, [post.fullname]: nextSaved }));
      toast.style = Toast.Style.Success;
      toast.title = nextSaved ? "Post saved" : "Removed from Saved";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to update saved state" });
    }
  }

  const allDropdownSubs = useMemo(() => {
    const seen = new Set<string>(["home", "popular", "all"]);
    const pinned: string[] = [];
    for (const s of [...customSubs, ...pinnedSubs]) {
      const k = s.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        pinned.push(s);
      }
    }
    const subscribed: string[] = [];
    for (const s of subscribedList ?? []) {
      const k = s.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        subscribed.push(s);
      }
    }
    return { pinned, subscribed };
  }, [customSubs, pinnedSubs, subscribedList]);

  const feedTitle = getFeedDisplayTitle(resolvedTarget);
  const canInspectSubreddit =
    resolvedTarget !== "home" &&
    resolvedTarget !== "popular" &&
    resolvedTarget !== "all" &&
    !resolvedTarget.includes("+");
  const hasVisibleItems = items.length > 0 || Boolean(quickSubMatch);

  const sortSubmenu = (
    <ActionPanel.Submenu title="Sort Order" icon={Icon.ArrowUpCircle} shortcut={modShortcut(["shift"], "o")}>
      {SORT_ITEMS.map((item) => (
        <Action
          key={item.value}
          title={item.title}
          icon={sortSel === item.value ? Icon.Checkmark : Icon.Circle}
          onAction={() => setSortSel(item.value)}
        />
      ))}
    </ActionPanel.Submenu>
  );

  // Only pass navigationTitle when rendered as a pushed subreddit view; root browse-feed omits it.
  const listNavProps = pushedSubreddit ? { navigationTitle: `r/${pushedSubreddit}` } : {};

  return (
    <List
      {...listNavProps}
      isLoading={isLoading}
      isShowingDetail={showDetail && hasVisibleItems}
      filtering={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      pagination={pagination}
      searchBarPlaceholder={
        pushedSubreddit ? `Filter r/${pushedSubreddit} posts...` : `Filter ${feedTitle} posts or type r/subreddit...`
      }
      searchBarAccessory={
        pushedSubreddit ? (
          <List.Dropdown tooltip="Sort Order" value={sortSel} onChange={(val) => setSortSel(val as SortSelection)}>
            {SORT_ITEMS.map((item) => (
              <List.Dropdown.Item key={item.value} title={item.title} value={item.value} />
            ))}
          </List.Dropdown>
        ) : (
          <List.Dropdown
            tooltip="Select Feed or Subreddit"
            value={resolvedTarget}
            onChange={(val) => setSelectedFeed(val)}
          >
            <List.Dropdown.Section title="Feeds">
              {authenticated ? <List.Dropdown.Item title="Home" value="home" icon={Icon.House} /> : null}
              <List.Dropdown.Item title="Popular" value="popular" icon={Icon.Stars} />
              <List.Dropdown.Item title="All" value="all" icon={Icon.Globe} />
            </List.Dropdown.Section>
            {allDropdownSubs.pinned.length > 0 ? (
              <List.Dropdown.Section title="Pinned Subreddits">
                {allDropdownSubs.pinned.map((sub) => (
                  <List.Dropdown.Item key={`pin-${sub}`} title={`r/${sub}`} value={sub} icon={Icon.Pin} />
                ))}
              </List.Dropdown.Section>
            ) : null}
            {allDropdownSubs.subscribed.length > 0 ? (
              <List.Dropdown.Section title="Subscriptions">
                {allDropdownSubs.subscribed.map((sub) => (
                  <List.Dropdown.Item key={`sub-${sub}`} title={`r/${sub}`} value={sub} icon={Icon.Star} />
                ))}
              </List.Dropdown.Section>
            ) : null}
          </List.Dropdown>
        )
      }
    >
      {feedError && !hasVisibleItems ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={`Could Not Load ${feedTitle}`}
          description={getErrorMessage(feedError)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Manage Account & Session" icon={Icon.PersonCircle} onAction={openAccountSessionCommand} />
              {!pushedSubreddit ? (
                <Action.Push
                  title="Open Another Subreddit"
                  icon={Icon.ArrowRight}
                  shortcut={modShortcut(["shift"], "g")}
                  target={<JumpSubredditForm onSelect={openCustomSubreddit} />}
                />
              ) : null}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : !isLoading && !hasVisibleItems ? (
        <List.EmptyView
          icon={Icon.Tray}
          title={`No Posts in ${feedTitle}`}
          description="Try another sort order, time range, or subreddit."
          actions={
            <ActionPanel>
              <Action title="Refresh Feed" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {sortSubmenu}
              {!pushedSubreddit ? (
                <Action.Push
                  title="Jump to Subreddit"
                  icon={Icon.ArrowRight}
                  shortcut={modShortcut(["shift"], "g")}
                  target={<JumpSubredditForm onSelect={openCustomSubreddit} />}
                />
              ) : null}
              <SessionUtilitySection />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {quickSubMatch && !pushedSubreddit ? (
            <List.Section title="Quick Jump">
              <List.Item
                key={`jump-${quickSubMatch}`}
                icon={Icon.ArrowRightCircle}
                title={`Open r/${quickSubMatch}`}
                subtitle="Switch feed to this subreddit"
                actions={
                  <ActionPanel>
                    <Action
                      title="Open Subreddit"
                      icon={Icon.ArrowRight}
                      onAction={() => openCustomSubreddit(quickSubMatch)}
                    />
                    <Action.OpenInBrowser
                      title="Open Subreddit in Browser"
                      url={`https://www.reddit.com/r/${quickSubMatch}/`}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          ) : null}

          <List.Section
            title={feedTitle}
            subtitle={`${sortLabel} · ${items.length} posts${authenticated ? "" : " · Anonymous"}`}
          >
            {items.map((post, idx) => {
              const vote = getEffectiveVote(post);
              const saved = getEffectiveSaved(post);
              const accessories: List.Item.Accessory[] = [];
              if (vote === "up") accessories.push({ icon: { source: Icon.ArrowUp, tintColor: Color.Orange } });
              else if (vote === "down") accessories.push({ icon: { source: Icon.ArrowDown, tintColor: Color.Blue } });
              if (saved) accessories.push({ icon: { source: Icon.Bookmark, tintColor: Color.Yellow } });
              if (post.nsfw) accessories.push({ tag: { value: "NSFW", color: Color.Red } });
              if (showDetail) {
                accessories.push({ text: formatScore(post.score) });
              } else {
                accessories.push({ text: `${formatScore(post.score)} pts` });
                accessories.push({ icon: Icon.SpeechBubble, text: String(post.numComments) });
                if (post.createdAt) accessories.push({ text: formatRelativeTime(post.createdAt) });
              }

              return (
                <List.Item
                  key={`${post.fullname}-${idx}`}
                  icon={
                    post.stickied
                      ? { source: Icon.Pin, tintColor: Color.Green }
                      : post.isVideo
                        ? Icon.Video
                        : post.images && post.images.length > 0
                          ? Icon.Image
                          : post.url
                            ? Icon.Link
                            : Icon.Document
                  }
                  title={post.title}
                  subtitle={
                    resolvedTarget.toLowerCase() === post.subreddit.toLowerCase()
                      ? `u/${post.author}`
                      : `r/${post.subreddit}`
                  }
                  keywords={[post.subreddit, post.author, post.flair ?? "", post.domain ?? ""]}
                  accessories={accessories}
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
                          {post.domain ? <List.Item.Detail.Metadata.Label title="Domain" text={post.domain} /> : null}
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
                        {resolvedTarget.toLowerCase() !== post.subreddit.toLowerCase() ? (
                          <Action.Push
                            title="Browse Subreddit"
                            icon={Icon.ArrowRight}
                            target={<SubredditFeedView pushedSubreddit={post.subreddit} />}
                          />
                        ) : null}
                        <Action.Push
                          title="Inspect Subreddit Info"
                          icon={Icon.Info}
                          target={<SubredditInfoView subreddit={post.subreddit} />}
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
                        <Action.CopyToClipboard title="Copy Post Title" content={post.title} />
                      </ActionPanel.Section>

                      {authenticated ? (
                        <ActionPanel.Section title="Interact">
                          <Action
                            title={vote === "up" ? "Remove Upvote" : "Upvote Post"}
                            icon={Icon.ArrowUp}
                            shortcut={modShortcut(["shift"], "u")}
                            onAction={() => handleVote(post, "up")}
                          />
                          <Action
                            title={vote === "down" ? "Remove Downvote" : "Downvote Post"}
                            icon={Icon.ArrowDown}
                            shortcut={modShortcut(["shift"], "d")}
                            onAction={() => handleVote(post, "down")}
                          />
                          <Action
                            title={saved ? "Unsave Post" : "Save Post"}
                            icon={Icon.Bookmark}
                            shortcut={modShortcut(["shift"], "s")}
                            onAction={() => handleToggleSave(post)}
                          />
                          <Action.Push
                            title="Reply to Post"
                            icon={Icon.SpeechBubble}
                            shortcut={modShortcut(["shift"], "r")}
                            target={
                              <ReplyCommentForm
                                targetFullname={post.fullname}
                                targetLabel={post.title}
                                targetPreview={post.selftext}
                                onReplied={revalidate}
                              />
                            }
                          />
                        </ActionPanel.Section>
                      ) : null}

                      <ActionPanel.Section title="Feed Controls">
                        {!pushedSubreddit ? sortSubmenu : null}
                        {!pushedSubreddit ? (
                          <Action.Push
                            title="Jump to Subreddit"
                            icon={Icon.MagnifyingGlass}
                            shortcut={modShortcut(["shift"], "g")}
                            target={<JumpSubredditForm onSelect={openCustomSubreddit} />}
                          />
                        ) : null}
                        {canInspectSubreddit ? (
                          <Action.Push
                            title="Inspect Current Subreddit"
                            icon={Icon.Info}
                            target={<SubredditInfoView subreddit={resolvedTarget} />}
                          />
                        ) : null}
                      </ActionPanel.Section>

                      <SessionUtilitySection onRefresh={revalidate} />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}
