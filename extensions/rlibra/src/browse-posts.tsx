import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Image,
  Keyboard,
  type LaunchProps,
  List,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AboutView } from "./components/about";
import { NotificationsView } from "./components/notifications";
import {
  type PostLoadMoreResult,
  PostDetailView,
} from "./components/post-detail";
import { ProfileView } from "./components/profile";
import {
  type PostSummary,
  type PostsPage,
  describeError,
  getHotPosts,
  getLatestPosts,
  searchPosts,
} from "./lib/api";
import {
  getCachedAvatar,
  isAllowedAvatarUrl,
  loadCircularAvatars,
} from "./lib/avatars";
import { SITE_URL } from "./lib/constants";
import { authorLabel, formatRelativeTime, postUrl } from "./lib/format";
import { UI } from "./lib/strings";
import { type AuthState, useAuth } from "./lib/use-auth";

type Feed = "latest" | "hot-24h" | "hot-7d";

interface PaginationState {
  feed: Feed;
  debouncedQuery: string;
  isFeedMode: boolean;
  isSearchMode: boolean;
  page: number;
  totalPages: number;
  total: number;
  posts: PostSummary[];
  isLoading: boolean;
  isLoadingMore: boolean;
}

const PAGE_SIZE = 20;
const SEARCH_PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 500;
const TABULAR_DIGIT_ZERO = 0x1d7e2;
const COUNT_PADDING = "\u2002";

const FEED_OPTIONS: Array<{
  value: Feed;
  title: string;
  icon: Icon;
}> = [
  { value: "latest", title: UI.browse.feedLatest, icon: Icon.Clock },
  { value: "hot-24h", title: UI.browse.feedHot24h, icon: Icon.Globe },
  { value: "hot-7d", title: UI.browse.feedHot7d, icon: Icon.Globe },
];

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function fetchPage(
  feed: Feed,
  page: number,
  signal?: AbortSignal,
): Promise<PostsPage> {
  if (feed === "latest") {
    return getLatestPosts(page, PAGE_SIZE, signal);
  }
  return getHotPosts(
    page,
    PAGE_SIZE,
    feed === "hot-24h" ? "24h" : "7d",
    signal,
  );
}

function postKeywords(post: PostSummary): string[] {
  return [
    post.author?.username,
    post.node?.name,
    post.node?.slug,
    ...(post.tags ?? []).map((tag) => tag.name),
  ].filter((value): value is string => Boolean(value));
}

function postIcon(post: PostSummary, avatarSources: Record<string, string>) {
  const avatarUrl = post.author?.avatar_url;
  if (!avatarUrl) return post.author ? Icon.Person : Icon.EyeDisabled;
  if (!isAllowedAvatarUrl(avatarUrl)) return Icon.Person;
  const source = avatarSources[avatarUrl] ?? getCachedAvatar(avatarUrl);
  if (!source) return Icon.Person;
  return {
    source,
    mask: Image.Mask.Circle,
    fallback: Icon.Person,
  };
}

function postSubtitle(post: PostSummary): string {
  return [
    authorLabel(post.author),
    post.node?.name ?? UI.common.unknownNode,
    formatRelativeTime(post.created_at),
  ].join(" · ");
}

function toTabularDigits(value: string): string {
  return value.replace(/\d/g, (digit) =>
    String.fromCodePoint(TABULAR_DIGIT_ZERO + Number(digit)),
  );
}

function formatCount(value: number, width: number): string {
  const count = Math.max(0, Math.trunc(value));
  return toTabularDigits(String(count).padEnd(width, COUNT_PADDING));
}

interface BrowsePostsLaunchContext {
  shortId?: unknown;
}

function launchShortId(
  context: BrowsePostsLaunchContext | undefined,
): string | undefined {
  if (typeof context?.shortId !== "string") return undefined;
  const shortId = context.shortId.trim();
  return shortId || undefined;
}

export default function BrowsePostsCommand({
  launchContext,
}: LaunchProps<{ launchContext?: BrowsePostsLaunchContext }>) {
  const auth = useAuth();
  const shortId = launchShortId(launchContext);

  if (shortId) {
    return <PostDetailView auth={auth} shortId={shortId} />;
  }

  return <BrowsePostsView auth={auth} />;
}

function BrowsePostsView({ auth }: { auth: AuthState }) {
  const [feed, setFeed] = useState<Feed>("latest");
  const [searchText, setSearchText] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const latestRequest = useRef(0);
  const [selectedItemId, setSelectedItemId] = useState<string>();
  const selectedItemIdRef = useRef<string | undefined>(undefined);
  const [avatarSources, setAvatarSources] = useState<Record<string, string>>(
    {},
  );
  const loadMorePromiseRef = useRef<Promise<void> | null>(null);
  const paginationRef = useRef<PaginationState>({
    feed: "latest",
    debouncedQuery: "",
    isFeedMode: true,
    isSearchMode: false,
    page: 1,
    totalPages: 1,
    total: 0,
    posts: [],
    isLoading: true,
    isLoadingMore: false,
  });

  const avatarUrls = useMemo(
    () => [
      ...new Set(
        posts
          .map((post) => post.author?.avatar_url)
          .filter((url): url is string => Boolean(url)),
      ),
    ],
    [posts],
  );

  const countColumnWidth = useMemo(() => {
    const maxCount = posts.reduce(
      (maximum, post) =>
        Math.max(maximum, post.comment_count ?? 0, post.views ?? 0),
      0,
    );
    return Math.max(3, String(maxCount).length);
  }, [posts]);

  const inputQuery = searchText.trim();
  const isFeedMode = inputQuery.length === 0;
  const isShortQuery = inputQuery.length === 1;
  const isSearchPending =
    inputQuery.length >= 2 && debouncedQuery !== inputQuery;
  const isSearchMode = inputQuery.length >= 2 && debouncedQuery === inputQuery;

  const paginationState = paginationRef.current;
  paginationState.feed = feed;
  paginationState.debouncedQuery = debouncedQuery;
  paginationState.isFeedMode = isFeedMode;
  paginationState.isSearchMode = isSearchMode;
  paginationState.page = page;
  paginationState.totalPages = totalPages;
  paginationState.total = total;
  paginationState.posts = posts;
  paginationState.isLoading = isLoading;
  paginationState.isLoadingMore = isLoadingMore;

  useEffect(() => {
    const query = searchText.trim();
    if (query.length < 2) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(
      () => setDebouncedQuery(query),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [searchText]);

  const loadFirstPage = useCallback(
    (
      request: (signal: AbortSignal) => Promise<PostsPage>,
      controller: AbortController,
      requestId: number,
    ) => {
      selectedItemIdRef.current = undefined;
      setSelectedItemId(undefined);
      setIsLoading(true);
      setIsLoadingMore(false);
      setError(undefined);
      setPosts([]);
      setPage(1);
      setTotalPages(1);
      setTotal(0);
      loadMorePromiseRef.current = null;
      const pagination = paginationRef.current;
      pagination.posts = [];
      pagination.page = 1;
      pagination.totalPages = 1;
      pagination.total = 0;
      pagination.isLoading = true;
      pagination.isLoadingMore = false;

      request(controller.signal)
        .then((result) => {
          if (requestId !== latestRequest.current) return;
          const nextPosts = result.posts ?? [];
          const nextPage = result.page ?? 1;
          const nextTotalPages = result.total_pages ?? 1;
          const nextTotal = result.total ?? nextPosts.length;
          paginationRef.current.posts = nextPosts;
          paginationRef.current.page = nextPage;
          paginationRef.current.totalPages = nextTotalPages;
          paginationRef.current.total = nextTotal;
          setPosts(nextPosts);
          setPage(nextPage);
          setTotalPages(nextTotalPages);
          setTotal(nextTotal);
        })
        .catch((reason: unknown) => {
          if (
            controller.signal.aborted ||
            requestId !== latestRequest.current
          ) {
            return;
          }
          setError(describeError(reason));
        })
        .finally(() => {
          if (requestId === latestRequest.current) {
            paginationRef.current.isLoading = false;
            setIsLoading(false);
          }
        });
    },
    [],
  );

  useEffect(() => {
    if (!isFeedMode) return;

    const controller = new AbortController();
    const requestId = ++latestRequest.current;

    loadFirstPage(
      (signal) => fetchPage(feed, 1, signal),
      controller,
      requestId,
    );

    return () => controller.abort();
  }, [feed, isFeedMode, loadFirstPage, reloadKey]);

  useEffect(() => {
    if (!isSearchMode) return;

    const controller = new AbortController();
    const requestId = ++latestRequest.current;

    loadFirstPage(
      (signal) => searchPosts(debouncedQuery, 1, SEARCH_PAGE_SIZE, signal),
      controller,
      requestId,
    );

    return () => controller.abort();
  }, [debouncedQuery, isSearchMode, loadFirstPage, reloadKey]);

  useEffect(() => {
    if (avatarUrls.length === 0) return;

    const controller = new AbortController();
    let cancelled = false;
    loadCircularAvatars(avatarUrls, controller.signal)
      .then((loaded) => {
        if (cancelled || Object.keys(loaded).length === 0) return;
        setAvatarSources((previous) => ({ ...previous, ...loaded }));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [avatarUrls]);

  const refresh = useCallback(() => {
    setReloadKey((value) => value + 1);
  }, []);

  const loadMore = useCallback(
    async (
      knownPostIds?: ReadonlySet<string>,
    ): Promise<PostLoadMoreResult | undefined> => {
      const buildResult = (): PostLoadMoreResult | undefined => {
        const pagination = paginationRef.current;
        if (pagination.isLoading) return undefined;
        return {
          posts: knownPostIds
            ? pagination.posts.filter(
                (post) => !knownPostIds.has(post.short_id),
              )
            : [],
          hasMore: pagination.page < pagination.totalPages,
        };
      };

      const pending = loadMorePromiseRef.current;
      if (pending) {
        await pending;
        return buildResult();
      }

      const pagination = paginationRef.current;
      if (pagination.isLoading) return undefined;

      const existing = buildResult();
      if (knownPostIds && existing && existing.posts.length > 0) {
        return existing;
      }
      if (!pagination.isFeedMode && !pagination.isSearchMode) return undefined;
      if (pagination.page >= pagination.totalPages) return existing;

      const requestId = latestRequest.current;
      const nextPage = pagination.page + 1;
      pagination.isLoadingMore = true;
      setIsLoadingMore(true);

      const request = (async (): Promise<void> => {
        try {
          const result = pagination.isSearchMode
            ? await searchPosts(
                pagination.debouncedQuery,
                nextPage,
                SEARCH_PAGE_SIZE,
              )
            : await fetchPage(pagination.feed, nextPage);
          if (requestId !== latestRequest.current) return;

          const nextPosts = result.posts ?? [];
          const currentPosts = paginationRef.current.posts;
          const existingIds = new Set(
            currentPosts.map((post) => post.short_id),
          );
          const newPosts = nextPosts.filter(
            (post) => !existingIds.has(post.short_id),
          );
          const mergedPosts = [...currentPosts, ...newPosts];
          const resolvedPage = result.page ?? nextPage;
          const resolvedTotalPages =
            result.total_pages ?? paginationRef.current.totalPages;
          const resolvedTotal = result.total ?? paginationRef.current.total;

          paginationRef.current.posts = mergedPosts;
          paginationRef.current.page = resolvedPage;
          paginationRef.current.totalPages = resolvedTotalPages;
          paginationRef.current.total = resolvedTotal;
          setPosts(mergedPosts);
          if (selectedItemIdRef.current === "loading-more") {
            const nextSelectedId =
              newPosts[0]?.short_id ?? mergedPosts.at(-1)?.short_id;
            selectedItemIdRef.current = nextSelectedId;
            setSelectedItemId(nextSelectedId);
          }
          setPage(resolvedPage);
          setTotalPages(resolvedTotalPages);
          setTotal(resolvedTotal);
        } catch (reason) {
          if (requestId !== latestRequest.current) return;
          if (selectedItemIdRef.current === "loading-more") {
            const nextSelectedId = paginationRef.current.posts.at(-1)?.short_id;
            selectedItemIdRef.current = nextSelectedId;
            setSelectedItemId(nextSelectedId);
          }
          if (!isAbortError(reason)) {
            void showFailureToast(reason, {
              title: UI.browse.loadMoreFailed,
              message: describeError(reason),
            });
          }
        } finally {
          if (requestId === latestRequest.current) {
            paginationRef.current.isLoadingMore = false;
            setIsLoadingMore(false);
          }
        }
      })();

      loadMorePromiseRef.current = request;
      const clearRequest = () => {
        if (loadMorePromiseRef.current === request) {
          loadMorePromiseRef.current = null;
        }
      };
      void request.then(clearRequest, clearRequest);
      await request;
      return buildResult();
    },
    [],
  );

  const hasMore = page < totalPages;
  const visiblePosts = isShortQuery || isSearchPending ? [] : posts;
  const visibleError = isShortQuery || isSearchPending ? undefined : error;
  const listIsLoading = isShortQuery ? false : isLoading || isSearchPending;
  const lastPostId = visiblePosts.at(-1)?.short_id;
  const paginationPageSize = isFeedMode ? PAGE_SIZE : SEARCH_PAGE_SIZE;
  const paginationHasMore =
    hasMore && !isShortQuery && !isSearchPending && visiblePosts.length > 0;
  const loadMoreForPagination = useCallback(() => {
    void loadMore();
  }, [loadMore]);

  const handleSelectionChange = useCallback(
    (id: string | null) => {
      const nextId = id ?? undefined;
      selectedItemIdRef.current = nextId;
      setSelectedItemId(nextId);
      if (
        nextId &&
        nextId === lastPostId &&
        hasMore &&
        !isLoading &&
        !isLoadingMore
      ) {
        void loadMore();
      }
    },
    [hasMore, isLoading, isLoadingMore, lastPostId, loadMore],
  );

  return (
    <List
      isLoading={listIsLoading}
      pagination={{
        pageSize: paginationPageSize,
        hasMore: paginationHasMore,
        onLoadMore: loadMoreForPagination,
      }}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      selectedItemId={selectedItemId}
      onSelectionChange={handleSelectionChange}
      searchBarPlaceholder={UI.browse.searchPlaceholder}
      searchBarAccessory={
        isFeedMode ? (
          <List.Dropdown
            tooltip={UI.browse.sortTooltip}
            value={feed}
            onChange={(value) => setFeed(value as Feed)}
          >
            {FEED_OPTIONS.map((option) => (
              <List.Dropdown.Item
                key={option.value}
                value={option.value}
                title={option.title}
                icon={option.icon}
              />
            ))}
          </List.Dropdown>
        ) : null
      }
    >
      {isShortQuery ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={UI.browse.queryTooShortTitle}
          description={UI.browse.queryTooShortDescription}
        />
      ) : listIsLoading && visiblePosts.length === 0 ? (
        <List.EmptyView
          icon={Icon.Clock}
          title={isFeedMode ? UI.browse.loadingFeed : UI.browse.loadingSearch}
        />
      ) : visibleError ? (
        <List.EmptyView
          icon={Icon.XMarkCircle}
          title={UI.browse.loadFailed}
          description={visibleError}
          actions={
            <ActionPanel>
              <Action
                title={UI.common.retry}
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
              <Action.OpenInBrowser
                title={UI.common.openOn2Libra}
                url={SITE_URL}
                icon={Icon.Globe}
              />
              <Action.Push
                title={UI.common.about}
                icon={Icon.Info}
                target={<AboutView />}
              />
              <AccountSection auth={auth} />
            </ActionPanel>
          }
        />
      ) : visiblePosts.length === 0 ? (
        <List.EmptyView
          icon={Icon.Document}
          title={isFeedMode ? UI.browse.noPosts : UI.browse.noSearchResults}
          description={
            isFeedMode
              ? UI.browse.noPostsDescription
              : UI.browse.noSearchResultsDescription(inputQuery)
          }
          actions={
            <ActionPanel>
              <Action
                title={UI.common.refresh}
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
              <Action.Push
                title={UI.common.about}
                icon={Icon.Info}
                target={<AboutView />}
              />
              <AccountSection auth={auth} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {visiblePosts.map((post, postIndex) => (
            <List.Item
              key={post.short_id}
              id={post.short_id}
              icon={postIcon(post, avatarSources)}
              title={post.title?.trim() || UI.common.untitled}
              subtitle={postSubtitle(post)}
              keywords={postKeywords(post)}
              accessories={[
                ...(post.is_pinned
                  ? [{ icon: Icon.Pin, tooltip: UI.common.pinned }]
                  : []),
                {
                  icon: Icon.SpeechBubble,
                  text: formatCount(post.comment_count ?? 0, countColumnWidth),
                  tooltip: UI.common.comments,
                },
                ...(typeof post.views === "number"
                  ? [
                      {
                        icon: Icon.Eye,
                        text: formatCount(post.views, countColumnWidth),
                        tooltip: UI.common.views,
                      },
                    ]
                  : []),
              ]}
              actions={
                <PostActions
                  post={post}
                  posts={visiblePosts}
                  postIndex={postIndex}
                  hasMore={hasMore}
                  onLoadMore={loadMore}
                  onRefresh={refresh}
                  auth={auth}
                />
              }
            />
          ))}
          {isLoadingMore ? (
            <List.Item
              key="loading-more"
              id="loading-more"
              icon={Icon.CircleProgress}
              title={UI.browse.loadingMore}
            />
          ) : null}
        </>
      )}
    </List>
  );
}

function PostActions({
  post,
  posts,
  postIndex,
  hasMore,
  onLoadMore,
  onRefresh,
  auth,
}: {
  post: PostSummary;
  posts: PostSummary[];
  postIndex: number;
  hasMore: boolean;
  onLoadMore: (
    knownPostIds?: ReadonlySet<string>,
  ) => Promise<PostLoadMoreResult | undefined>;
  onRefresh: () => void;
  auth: AuthState;
}) {
  const url = postUrl(post);

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push
          title={UI.browse.viewDetails}
          icon={Icon.Eye}
          target={
            <PostDetailView
              auth={auth}
              shortId={post.short_id}
              summary={post}
              posts={posts}
              postIndex={postIndex}
              hasMore={hasMore}
              onLoadMore={onLoadMore}
              showNavigationTitle
            />
          }
        />
        <Action.OpenInBrowser
          title={UI.common.openOn2Libra}
          url={url}
          icon={Icon.Globe}
        />
        <Action.CopyToClipboard
          title={UI.common.copyLink}
          content={url}
          icon={Icon.Link}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {hasMore ? (
          <Action
            title={UI.browse.loadMore}
            icon={Icon.ArrowDown}
            onAction={() => {
              void onLoadMore();
            }}
          />
        ) : null}
        <Action
          title={UI.common.refresh}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
        <Action.Push
          title={UI.common.about}
          icon={Icon.Info}
          target={<AboutView />}
        />
      </ActionPanel.Section>
      <AccountSection auth={auth} />
    </ActionPanel>
  );
}

function AccountSection({ auth }: { auth: AuthState }) {
  const isChecking = auth.isChecking && !auth.user;

  return (
    <ActionPanel.Section title={UI.browse.accountSection}>
      {auth.user ? (
        <>
          <Action.Push
            title={UI.notifications.view}
            icon={Icon.Bell}
            target={<NotificationsView auth={auth} showNavigationTitle />}
          />
          <Action.Push
            title={UI.browse.viewProfile}
            icon={Icon.Person}
            target={<ProfileView auth={auth} />}
          />
          <Action.OpenInBrowser
            title={`@${auth.user.username}`}
            url={`${SITE_URL}/user/${encodeURIComponent(auth.user.username)}/about`}
            icon={Icon.Person}
          />
          <Action
            title={UI.browse.signOut}
            icon={{ source: Icon.Logout, tintColor: Color.Red }}
            style={Action.Style.Destructive}
            onAction={auth.logout}
          />
        </>
      ) : (
        <Action
          title={
            auth.isLoggingIn
              ? UI.browse.waitingForAuthorization
              : isChecking
                ? UI.browse.checkingSignIn
                : UI.browse.signIn
          }
          icon={isChecking ? Icon.Clock : Icon.Key}
          onAction={auth.login}
        />
      )}
    </ActionPanel.Section>
  );
}
