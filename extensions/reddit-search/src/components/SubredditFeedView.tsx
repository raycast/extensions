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
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import useFavoriteSubreddits from "../FavoriteSubreddits";
import {
  escapeMarkdownText,
  formatRelativeTime,
  formatScore,
  getErrorMessage,
  modShortcut,
  truncateLine,
} from "../oauth/format";
import { useScopedError } from "../oauth/hooks";
import { getLocalOAuthSnapshot, subscribeAuthChanges } from "../oauth/redditAuth";
import { getRedditOAuthClient } from "../oauth/redditOAuthClient";
import type { FeedSort, RedditPost, TimeRange } from "../oauth/types";
import { isSafeHttpUrl, normalizeSubreddit } from "../oauth/urls";
import {
  AccountUtilitySection,
  PostFullDetailView,
  buildPostPreviewMarkdown,
  openRedditAccountCommand,
} from "./CommonActions";
import { PostThreadView } from "./PostThreadView";
import { ReplyCommentForm } from "./ReplyCommentForm";
import { SubredditInfoView } from "./SubredditInfoView";
import { UserProfileView } from "./UserProfileView";

export interface SubredditFeedViewProps {
  /** When provided, locks the view to a specific subreddit and sets a pushed `navigationTitle`. */
  pushedSubreddit?: string;
  /** Optional fallback text passed by Raycast when invoked as a fallback command. */
  initialFallbackText?: string;
}

interface SortChoice {
  id: string;
  title: string;
  sort: FeedSort;
  timeRange?: TimeRange;
}

const SORT_CHOICES: SortChoice[] = [
  { id: "hot", title: "Hot", sort: "hot" },
  { id: "new", title: "New", sort: "new" },
  { id: "rising", title: "Rising", sort: "rising" },
  { id: "top:day", title: "Top (Today)", sort: "top", timeRange: "day" },
  { id: "top:week", title: "Top (This Week)", sort: "top", timeRange: "week" },
  { id: "top:month", title: "Top (This Month)", sort: "top", timeRange: "month" },
  { id: "top:year", title: "Top (This Year)", sort: "top", timeRange: "year" },
  { id: "top:all", title: "Top (All Time)", sort: "top", timeRange: "all" },
];

const HOME_SORT_CHOICES: SortChoice[] = [{ id: "best", title: "Best", sort: "best" }, ...SORT_CHOICES];

function parseFavoriteName(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^\/?r\//i, "")
    .replace(/\/+$/, "");
  if (!cleaned) return null;
  try {
    return normalizeSubreddit(cleaned, { allowMulti: false });
  } catch {
    return null;
  }
}

function parseLimitPreference(raw: string | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 25;
  return Math.min(50, Math.max(10, Math.round(n)));
}

function parseInitialFeed(pushedSubreddit?: string, fallbackText?: string, defaultFeed?: string): string {
  if (pushedSubreddit) {
    try {
      return normalizeSubreddit(pushedSubreddit, { allowMulti: true });
    } catch {
      return pushedSubreddit.replace(/^\/?r\//i, "").replace(/\/+$/, "");
    }
  }

  if (fallbackText?.trim()) {
    const cleaned = fallbackText
      .trim()
      .replace(/^\/?r\//i, "")
      .replace(/\/+$/, "");
    try {
      return normalizeSubreddit(cleaned, { allowMulti: true });
    } catch {
      // ignore non-subreddit fallback text
    }
  }

  if (defaultFeed === "home" || defaultFeed === "all" || defaultFeed === "popular") {
    return defaultFeed;
  }
  return "popular";
}

function parseInitialSort(defaultSort?: string): { sort: FeedSort; timeRange: TimeRange } {
  if (defaultSort === "new" || defaultSort === "rising" || defaultSort === "top" || defaultSort === "hot") {
    return { sort: defaultSort, timeRange: "day" };
  }
  return { sort: "hot", timeRange: "day" };
}

interface JumpFormValues {
  subreddit: string;
}

function JumpSubredditForm({ onSelect }: { onSelect: (subreddit: string) => void }) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps, setValidationError } = useForm<JumpFormValues>({
    validation: {
      subreddit: FormValidation.Required,
    },
    async onSubmit(values) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        const clean = normalizeSubreddit(values.subreddit, { allowMulti: true });
        // Pop the form BEFORE calling `onSelect` so pushing a nested subreddit feed
        // does not get immediately popped by the form closing.
        pop();
        onSelect(clean);
      } catch (err) {
        setValidationError("subreddit", getErrorMessage(err, "Enter a valid subreddit name (e.g. macapps)."));
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="Jump to Subreddit"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open Subreddit Feed" icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Subreddit"
        placeholder="e.g. macapps, programming, or tech+science"
        info="Enter a subreddit name, r/name, Reddit URL, or multi-subreddit joined with +."
        autoFocus
        {...itemProps.subreddit}
      />
    </Form>
  );
}

export function SubredditFeedView({ pushedSubreddit, initialFallbackText }: SubredditFeedViewProps) {
  const prefs = getPreferenceValues<Preferences>();
  const { push } = useNavigation();
  const [favoriteSubreddits, addFavoriteSubreddit, removeFavoriteSubreddit] = useFavoriteSubreddits();

  const initialSortState = parseInitialSort(prefs.defaultSort);
  const [feedTarget, setFeedTarget] = useState<string>(() =>
    parseInitialFeed(pushedSubreddit, initialFallbackText, prefs.defaultFeed),
  );
  const [customTargets, setCustomTargets] = useState<string[]>([]);
  const [sort, setSort] = useState<FeedSort>(initialSortState.sort);
  const [timeRange, setTimeRange] = useState<TimeRange>(initialSortState.timeRange);
  const [searchText, setSearchText] = useState("");
  const [isShowingDetail, setIsShowingDetail] = useState(true);
  const [authVersion, setAuthVersion] = useState(0);
  const [voteOverrides, setVoteOverrides] = useState<Record<string, "up" | "down" | undefined>>({});
  const [saveOverrides, setSaveOverrides] = useState<Record<string, boolean>>({});
  const forceRefreshRef = useRef(false);

  useEffect(() => {
    return subscribeAuthChanges(() => {
      setAuthVersion((v) => v + 1);
    });
  }, []);

  const includeNsfw = Boolean(prefs.showNsfw);
  const pageLimit = parseLimitPreference(prefs.resultLimit);

  // Silent secondary hook for local OAuth sign-in state (no toast spam when anonymous)
  const { data: localAuth, isLoading: isAuthLoading } = usePromise(
    async (version: number) => {
      void version;
      return getLocalOAuthSnapshot();
    },
    [authVersion],
    {
      onError: () => {},
    },
  );
  const signedIn = Boolean(localAuth?.signedIn);

  // Silent secondary hook for OAuth subscriptions in the root feed picker
  const subsAbortRef = useRef<AbortController | undefined>(undefined);
  const { data: subscriptionsPage } = usePromise(
    async (version: number) => {
      void version;
      return getRedditOAuthClient().getSubscriptions({ limit: 50, signal: subsAbortRef.current?.signal });
    },
    [authVersion],
    {
      execute: signedIn && !pushedSubreddit,
      abortable: subsAbortRef,
      onError: () => {},
    },
  );

  const favoriteNames = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of favoriteSubreddits) {
      const name = parseFavoriteName(raw);
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        out.push(name);
      }
    }
    return out;
  }, [favoriteSubreddits]);

  const favoriteSet = useMemo(() => new Set(favoriteNames.map((n) => n.toLowerCase())), [favoriteNames]);

  const subscribedNames = useMemo(() => {
    const out: string[] = [];
    const seen = new Set<string>(["popular", "all", "home", ...favoriteNames.map((n) => n.toLowerCase())]);
    for (const sub of subscriptionsPage?.items ?? []) {
      const lower = sub.name.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        out.push(sub.name);
      }
    }
    return out;
  }, [subscriptionsPage?.items, favoriteNames]);

  const effectiveTarget = pushedSubreddit ? parseInitialFeed(pushedSubreddit) : feedTarget;
  const effectiveSort: FeedSort = sort === "best" && effectiveTarget !== "home" ? "hot" : sort;
  const currentSortId = effectiveSort === "top" ? `top:${timeRange}` : effectiveSort;
  const feedKey = `${effectiveTarget}::${effectiveSort}::${effectiveSort === "top" ? timeRange : ""}::${includeNsfw}::${authVersion}`;
  const activeFetchKeyRef = useRef(feedKey);
  const feedAbortRef = useRef<AbortController | undefined>(undefined);

  const { data, isLoading, error, pagination, revalidate } = usePromise(
    (target: string, selectedSort: FeedSort, selectedTime: TimeRange, nsfw: boolean, limit: number, _auth: number) =>
      async (options: { cursor?: string }) => {
        activeFetchKeyRef.current = `${target}::${selectedSort}::${selectedSort === "top" ? selectedTime : ""}::${nsfw}::${_auth}`;
        const forceRefresh = forceRefreshRef.current;
        forceRefreshRef.current = false;
        const page = await getRedditOAuthClient().getFeed({
          target,
          sort: selectedSort,
          timeRange: selectedSort === "top" ? selectedTime : undefined,
          limit,
          after: options.cursor,
          includeNsfw: nsfw,
          forceRefresh,
          signal: feedAbortRef.current?.signal,
        });
        return {
          data: page.items,
          hasMore: page.hasMore,
          cursor: page.after,
        };
      },
    [effectiveTarget, effectiveSort, timeRange, includeNsfw, pageLimit, authVersion],
    {
      execute: effectiveTarget !== "home" || signedIn,
      abortable: feedAbortRef,
      failureToastOptions: {
        title: "Failed to Load Feed",
      },
    },
  );

  const scopedError = useScopedError(feedKey, error, isLoading, activeFetchKeyRef);

  const posts: RedditPost[] = useMemo(() => {
    return (data ?? []).map((post) => {
      const hasVoteOverride = Object.prototype.hasOwnProperty.call(voteOverrides, post.fullname);
      const hasSaveOverride = Object.prototype.hasOwnProperty.call(saveOverrides, post.fullname);
      if (!hasVoteOverride && !hasSaveOverride) return post;
      return {
        ...post,
        ...(hasVoteOverride ? { voted: voteOverrides[post.fullname] } : {}),
        ...(hasSaveOverride ? { saved: saveOverrides[post.fullname] } : {}),
      };
    });
  }, [data, voteOverrides, saveOverrides]);

  const handleSelectSortId = (sortId: string) => {
    const choice = HOME_SORT_CHOICES.find((c) => c.id === sortId);
    if (!choice) return;
    setSort(choice.sort);
    if (choice.timeRange) setTimeRange(choice.timeRange);
  };

  const handleJumpSubreddit = (subreddit: string) => {
    const clean = normalizeSubreddit(subreddit, { allowMulti: true });
    if (pushedSubreddit) {
      push(<SubredditFeedView pushedSubreddit={clean} />);
      return;
    }
    const lower = clean.toLowerCase();
    const isBuiltIn = lower === "popular" || lower === "all" || lower === "home";
    const isKnown =
      isBuiltIn ||
      favoriteNames.some((n) => n.toLowerCase() === lower) ||
      subscribedNames.some((n) => n.toLowerCase() === lower);
    if (!isKnown) {
      setCustomTargets((prev) => (prev.some((n) => n.toLowerCase() === lower) ? prev : [clean, ...prev]));
    }
    setFeedTarget(clean);
    setSearchText("");
  };

  const handleRefresh = () => {
    forceRefreshRef.current = true;
    void revalidate();
  };

  const handleVote = async (post: RedditPost, targetVote: "up" | "down") => {
    const nextVote = post.voted === targetVote ? undefined : targetVote;
    const dir: 1 | -1 | 0 = nextVote === "up" ? 1 : nextVote === "down" ? -1 : 0;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: dir === 1 ? "Upvoting..." : dir === -1 ? "Downvoting..." : "Clearing Vote...",
      });
      await getRedditOAuthClient().vote(post.fullname, dir);
      setVoteOverrides((prev) => ({ ...prev, [post.fullname]: nextVote }));
      toast.style = Toast.Style.Success;
      toast.title = dir === 1 ? "Upvoted" : dir === -1 ? "Downvoted" : "Vote Removed";
    } catch (err) {
      await showFailureToast(err, { title: "Vote Failed" });
    }
  };

  const handleToggleSave = async (post: RedditPost) => {
    const nextSaved = !post.saved;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: nextSaved ? "Saving..." : "Unsaving...",
      });
      await getRedditOAuthClient().setSaved(post.fullname, nextSaved);
      setSaveOverrides((prev) => ({ ...prev, [post.fullname]: nextSaved }));
      toast.style = Toast.Style.Success;
      toast.title = nextSaved ? "Saved" : "Unsaved";
    } catch (err) {
      await showFailureToast(err, { title: nextSaved ? "Save Failed" : "Unsave Failed" });
    }
  };

  const handleToggleFavorite = async (subreddit: string) => {
    const pathKey = `/r/${subreddit}/`;
    const isFav = favoriteSet.has(subreddit.toLowerCase());
    if (isFav) {
      await removeFavoriteSubreddit(pathKey);
      await showToast({ style: Toast.Style.Success, title: `Removed r/${subreddit} from Favorites` });
    } else {
      await addFavoriteSubreddit(pathKey);
      await showToast({ style: Toast.Style.Success, title: `Added r/${subreddit} to Favorites` });
    }
  };

  const sortChoices = effectiveTarget === "home" ? HOME_SORT_CHOICES : SORT_CHOICES;
  const currentSortLabel = sortChoices.find((c) => c.id === currentSortId)?.title ?? "Hot";
  const feedTitle =
    effectiveTarget === "home"
      ? "Home"
      : effectiveTarget === "popular"
        ? "r/popular"
        : effectiveTarget === "all"
          ? "r/all"
          : `r/${effectiveTarget}`;

  const quickJumpCandidate = useMemo(() => {
    const trimmed = searchText.trim();
    if (!/^r\/[A-Za-z0-9_+-]{2,}$/i.test(trimmed)) return null;
    try {
      return normalizeSubreddit(trimmed, { allowMulti: true });
    } catch {
      return null;
    }
  }, [searchText]);

  const isHomeSignedOut = effectiveTarget === "home" && !isAuthLoading && !signedIn;
  const sourceLabel = posts[0]?.source === "rss" ? " \u00b7 Public Atom Feed" : "";

  return (
    <List
      isLoading={isLoading || (effectiveTarget === "home" && isAuthLoading)}
      isShowingDetail={isShowingDetail}
      filtering={true}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      pagination={pagination}
      searchBarPlaceholder={`Filter ${feedTitle} (${currentSortLabel}) or type r/subreddit...`}
      {...(pushedSubreddit ? { navigationTitle: `r/${effectiveTarget}` } : {})}
      searchBarAccessory={
        pushedSubreddit ? (
          <List.Dropdown tooltip="Sort Feed" value={currentSortId} onChange={handleSelectSortId}>
            {SORT_CHOICES.map((choice) => (
              <List.Dropdown.Item key={choice.id} title={choice.title} value={choice.id} />
            ))}
          </List.Dropdown>
        ) : (
          <List.Dropdown tooltip="Select Feed" value={effectiveTarget} onChange={setFeedTarget}>
            <List.Dropdown.Section title="Feeds">
              <List.Dropdown.Item title="Popular" value="popular" icon={Icon.Bolt} />
              <List.Dropdown.Item title="All" value="all" icon={Icon.Globe} />
              <List.Dropdown.Item
                title={signedIn ? "Home" : "Home (Sign In Required)"}
                value="home"
                icon={Icon.House}
              />
            </List.Dropdown.Section>
            {customTargets.length > 0 && (
              <List.Dropdown.Section title="Recent Jumps">
                {customTargets.map((sub) => (
                  <List.Dropdown.Item key={`custom-${sub}`} title={`r/${sub}`} value={sub} icon={Icon.ArrowRight} />
                ))}
              </List.Dropdown.Section>
            )}
            {favoriteNames.length > 0 && (
              <List.Dropdown.Section title="Favorite Subreddits">
                {favoriteNames.map((sub) => (
                  <List.Dropdown.Item key={`fav-${sub}`} title={`r/${sub}`} value={sub} icon={Icon.Star} />
                ))}
              </List.Dropdown.Section>
            )}
            {subscribedNames.length > 0 && (
              <List.Dropdown.Section title="Subscribed Subreddits">
                {subscribedNames.map((sub) => (
                  <List.Dropdown.Item key={`sub-${sub}`} title={`r/${sub}`} value={sub} icon={Icon.CheckCircle} />
                ))}
              </List.Dropdown.Section>
            )}
          </List.Dropdown>
        )
      }
    >
      {quickJumpCandidate && (
        <List.Section title="Quick Jump">
          <List.Item
            id={`quick-jump-${quickJumpCandidate}`}
            title={`Open r/${quickJumpCandidate}`}
            subtitle={!isShowingDetail ? "Switch feed to this subreddit" : undefined}
            keywords={[searchText, quickJumpCandidate]}
            icon={{ source: Icon.ArrowRight, tintColor: Color.Orange }}
            detail={
              <List.Item.Detail
                markdown={`## r/${escapeMarkdownText(quickJumpCandidate)}\n\nPress **Enter** to load posts from **r/${escapeMarkdownText(quickJumpCandidate)}**${quickJumpCandidate.includes("+") ? " (multi-subreddit feed)" : ""}.`}
              />
            }
            actions={
              <ActionPanel>
                <Action
                  title="Open Subreddit Feed"
                  icon={Icon.ArrowRight}
                  onAction={() => handleJumpSubreddit(quickJumpCandidate)}
                />
                {!quickJumpCandidate.includes("+") && (
                  <Action.Push
                    title="Inspect Subreddit Info"
                    icon={Icon.Info}
                    target={
                      <SubredditInfoView
                        subreddit={quickJumpCandidate}
                        onBrowseSubreddit={(sub) => push(<SubredditFeedView pushedSubreddit={sub} />)}
                      />
                    }
                  />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {posts.length > 0 && (
        <List.Section title={`${feedTitle} \u00b7 ${currentSortLabel} (${posts.length}${sourceLabel})`}>
          {posts.map((post, idx) => {
            const safeExternalUrl = post.url && isSafeHttpUrl(post.url) ? post.url : undefined;
            const isOAuthPost = post.source === "oauth";
            const canInspectAuthor = post.author !== "[deleted]" && post.author !== "[unknown]";
            const isFav = favoriteSet.has(post.subreddit.toLowerCase());

            return (
              <List.Item
                key={`${post.fullname}-${idx}`}
                title={post.title}
                subtitle={!isShowingDetail ? `r/${post.subreddit}` : undefined}
                keywords={[post.subreddit, post.author, post.flair ?? "", post.domain ?? ""]}
                accessories={[
                  ...(post.nsfw ? [{ tag: { value: "NSFW", color: Color.Red } }] : []),
                  ...(post.score !== undefined ? [{ text: formatScore(post.score), tooltip: "Score" }] : []),
                  ...(post.numComments !== undefined
                    ? [{ icon: Icon.Message, text: formatScore(post.numComments), tooltip: "Comments" }]
                    : []),
                  ...(post.createdAt ? [{ text: formatRelativeTime(post.createdAt) }] : []),
                  ...(post.voted === "up" ? [{ icon: { source: Icon.ArrowUp, tintColor: Color.Orange } }] : []),
                  ...(post.voted === "down" ? [{ icon: { source: Icon.ArrowDown, tintColor: Color.Blue } }] : []),
                  ...(post.saved ? [{ icon: { source: Icon.Bookmark, tintColor: Color.Yellow } }] : []),
                ]}
                detail={<List.Item.Detail markdown={buildPostPreviewMarkdown(post)} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.Push
                        title="Read Thread & Comments"
                        icon={Icon.Message}
                        target={
                          <PostThreadView
                            postRef={post.permalink}
                            initialPost={post}
                            onBrowseSubreddit={(sub) => push(<SubredditFeedView pushedSubreddit={sub} />)}
                          />
                        }
                      />
                      <Action.OpenInBrowser title="Open Post on Reddit" url={post.permalink} icon={Icon.Globe} />
                      {safeExternalUrl && (
                        <Action.OpenInBrowser
                          title="Open Link in Browser"
                          url={safeExternalUrl}
                          icon={Icon.Link}
                          shortcut={modShortcut(["shift"], "o")}
                        />
                      )}
                      <Action.Push
                        title="Read Full Post"
                        icon={Icon.Text}
                        shortcut={modShortcut([], "o")}
                        target={<PostFullDetailView post={post} />}
                      />
                      <Action.CopyToClipboard
                        title="Copy Post Link"
                        content={post.permalink}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action
                        title={isShowingDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                        icon={Icon.Sidebar}
                        shortcut={modShortcut(["shift"], "d")}
                        onAction={() => setIsShowingDetail((prev) => !prev)}
                      />
                    </ActionPanel.Section>

                    {isOAuthPost && (
                      <ActionPanel.Section title="Interact">
                        {!post.locked && !post.archived && (
                          <Action.Push
                            title="Reply to Post"
                            icon={Icon.Message}
                            shortcut={modShortcut(["shift"], "r")}
                            target={
                              <ReplyCommentForm
                                targetFullname={post.fullname}
                                targetLabel={`r/${post.subreddit} \u2014 ${truncateLine(post.title, 70)}`}
                                targetPreview={post.selftext}
                              />
                            }
                          />
                        )}
                        <Action
                          title={post.voted === "up" ? "Remove Upvote" : "Upvote Post"}
                          icon={Icon.ArrowUp}
                          shortcut={modShortcut(["shift"], "u")}
                          onAction={() => handleVote(post, "up")}
                        />
                        <Action
                          title={post.voted === "down" ? "Remove Downvote" : "Downvote Post"}
                          icon={Icon.ArrowDown}
                          shortcut={modShortcut(["alt"], "d")}
                          onAction={() => handleVote(post, "down")}
                        />
                        <Action
                          title={post.saved ? "Unsave Post" : "Save Post"}
                          icon={Icon.Bookmark}
                          shortcut={modShortcut(["shift"], "s")}
                          onAction={() => handleToggleSave(post)}
                        />
                      </ActionPanel.Section>
                    )}

                    <ActionPanel.Section title="Explore & Sort">
                      <ActionPanel.Submenu title="Sort Feed" icon={Icon.Filter} shortcut={modShortcut([], "s")}>
                        {sortChoices.map((choice) => (
                          <Action
                            key={choice.id}
                            title={choice.title}
                            icon={choice.id === currentSortId ? Icon.Checkmark : undefined}
                            onAction={() => handleSelectSortId(choice.id)}
                          />
                        ))}
                      </ActionPanel.Submenu>
                      <Action.Push
                        title="Jump to Subreddit"
                        icon={Icon.ArrowRight}
                        shortcut={modShortcut([], "g")}
                        target={<JumpSubredditForm onSelect={handleJumpSubreddit} />}
                      />
                      {(!pushedSubreddit || pushedSubreddit.toLowerCase() !== post.subreddit.toLowerCase()) && (
                        <Action.Push
                          title="Browse Subreddit"
                          icon={Icon.List}
                          target={<SubredditFeedView pushedSubreddit={post.subreddit} />}
                        />
                      )}
                      <Action.Push
                        title="Inspect Subreddit Info"
                        icon={Icon.Info}
                        shortcut={modShortcut(["shift"], "i")}
                        target={
                          <SubredditInfoView
                            subreddit={post.subreddit}
                            onBrowseSubreddit={(sub) => push(<SubredditFeedView pushedSubreddit={sub} />)}
                          />
                        }
                      />
                      {canInspectAuthor && (
                        <Action.Push
                          title="View Author Profile"
                          icon={Icon.Person}
                          shortcut={modShortcut(["shift"], "p")}
                          target={<UserProfileView username={post.author} />}
                        />
                      )}
                      <Action
                        title={isFav ? "Remove Subreddit from Favorites" : "Add Subreddit to Favorites"}
                        icon={isFav ? Icon.StarDisabled : Icon.Star}
                        onAction={() => handleToggleFavorite(post.subreddit)}
                      />
                    </ActionPanel.Section>

                    <AccountUtilitySection onRefresh={handleRefresh} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      {!isLoading && posts.length === 0 && (
        <List.EmptyView
          icon={
            isHomeSignedOut
              ? Icon.PersonCircle
              : scopedError
                ? { source: Icon.ExclamationMark, tintColor: Color.Red }
                : Icon.List
          }
          title={
            isHomeSignedOut
              ? "Sign In to View Your Home Feed"
              : scopedError
                ? "Could Not Load Feed"
                : `No Posts Found in ${feedTitle}`
          }
          description={
            isHomeSignedOut
              ? "Connect your Reddit account via official OAuth2 in Reddit Account, or switch to Popular or All."
              : scopedError
                ? getErrorMessage(scopedError)
                : "Try another sort option, refresh the feed, or jump to another subreddit."
          }
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {isHomeSignedOut ? (
                  <>
                    <Action
                      title="Sign in with Reddit"
                      icon={Icon.PersonCircle}
                      onAction={() => {
                        void openRedditAccountCommand();
                      }}
                    />
                    <Action title="Switch to Popular Feed" icon={Icon.Bolt} onAction={() => setFeedTarget("popular")} />
                  </>
                ) : (
                  <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
                )}
                <Action.Push
                  title="Jump to Subreddit"
                  icon={Icon.ArrowRight}
                  shortcut={modShortcut([], "g")}
                  target={<JumpSubredditForm onSelect={handleJumpSubreddit} />}
                />
              </ActionPanel.Section>
              <AccountUtilitySection onRefresh={isHomeSignedOut ? handleRefresh : undefined} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
