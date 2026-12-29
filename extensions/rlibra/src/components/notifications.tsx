import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  updateCommandMetadata,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type Emoji,
  type NotificationItem,
  type NotificationType,
  NOTIFICATION_TYPES,
  describeActionError,
  getNotificationUnreadCount,
  getNotifications,
  markNotificationsRead,
} from "../lib/api";
import { loadCircularAvatars } from "../lib/avatars";
import { SITE_URL } from "../lib/constants";
import { createEmojiLookup, loadEmojis } from "../lib/emojis";
import { formatDateTime, formatRelativeTime } from "../lib/format";
import {
  isSiteUrl,
  type NotificationTarget,
  notificationAvatarUrl,
  notificationIcon,
  notificationKeywords,
  notificationSummary,
  notificationTarget,
  notificationTitle,
  typeMeta,
} from "../lib/notifications";
import { UI } from "../lib/strings";
import type { AuthState } from "../lib/use-auth";
import { FullscreenLoadingView } from "./fullscreen-loading";
import { PostDetailView } from "./post-detail";

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;
const MAX_KEYWORD_LENGTH = 50;
const NOTIFICATION_SITE_URL = `${SITE_URL}/notifications`;

type NotificationFilter = "all" | "unread" | NotificationType;

interface NotificationActionsProps {
  auth: AuthState;
  item: NotificationItem;
  target: NotificationTarget;
  unreadCount?: number;
  hasMore: boolean;
  onMarkAsRead: (item: NotificationItem) => Promise<void>;
  onMarkAllAsRead: () => Promise<void>;
  onRefresh: () => void;
  onLoadMore: () => Promise<void>;
}

function NotificationActions({
  auth,
  item,
  target,
  unreadCount,
  hasMore,
  onMarkAsRead,
  onMarkAllAsRead,
  onRefresh,
  onLoadMore,
}: NotificationActionsProps) {
  const isUnread = item.is_read !== true;
  const isExternalLink = Boolean(
    target.url && !isSiteUrl(target.url) && !target.username,
  );
  const openAction = target.shortId ? (
    <Action.Push
      title={UI.notifications.openPost}
      icon={Icon.Eye}
      onPush={() => {
        if (isUnread) void onMarkAsRead(item);
      }}
      target={
        <PostDetailView
          auth={auth}
          shortId={target.shortId}
          showNavigationTitle
        />
      }
    />
  ) : target.username && target.url ? (
    <Action.OpenInBrowser
      title={UI.notifications.openProfile}
      url={target.url}
      icon={Icon.Person}
      onOpen={() => {
        if (isUnread) void onMarkAsRead(item);
      }}
    />
  ) : target.url ? (
    <Action.OpenInBrowser
      title={
        isExternalLink ? UI.notifications.openLink : UI.common.openOn2Libra
      }
      url={target.url}
      icon={Icon.Globe}
      onOpen={() => {
        if (isUnread) void onMarkAsRead(item);
      }}
    />
  ) : isUnread ? (
    <Action
      title={UI.notifications.markRead}
      icon={Icon.CheckCircle}
      onAction={() => void onMarkAsRead(item)}
    />
  ) : (
    <Action.OpenInBrowser
      title={UI.common.openOn2Libra}
      url={NOTIFICATION_SITE_URL}
      icon={Icon.Globe}
    />
  );

  return (
    <ActionPanel>
      {openAction}
      <ActionPanel.Section>
        {target.shortId && target.url ? (
          <Action.OpenInBrowser
            title={UI.common.openOn2Libra}
            url={target.url}
            icon={Icon.Globe}
            onOpen={() => {
              if (isUnread) void onMarkAsRead(item);
            }}
          />
        ) : null}
        {isUnread && (target.shortId || target.url || target.username) ? (
          <Action
            title={UI.notifications.markRead}
            icon={Icon.CheckCircle}
            onAction={() => void onMarkAsRead(item)}
          />
        ) : null}
        {unreadCount === undefined || unreadCount > 0 ? (
          <Action
            title={UI.notifications.markAllRead}
            icon={Icon.CheckCircle}
            onAction={onMarkAllAsRead}
          />
        ) : null}
        <Action
          title={UI.common.refresh}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
        {hasMore ? (
          <Action
            title={UI.notifications.loadMore}
            icon={Icon.ArrowDown}
            onAction={() => void onLoadMore()}
          />
        ) : null}
      </ActionPanel.Section>
      {target.url ? (
        <ActionPanel.Section>
          <Action.CopyToClipboard
            title={UI.notifications.copyLink}
            content={target.url}
            icon={Icon.Link}
          />
        </ActionPanel.Section>
      ) : null}
    </ActionPanel>
  );
}

export interface NotificationsViewProps {
  auth: AuthState;
  updateCommandSubtitle?: boolean;
  showNavigationTitle?: boolean;
}

export function NotificationsView({
  auth,
  updateCommandSubtitle = false,
  showNavigationTitle = false,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [searchText, setSearchText] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState<number>();
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string>();
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState<string>();
  const [avatarSources, setAvatarSources] = useState<Record<string, string>>(
    {},
  );
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const emojiLookup = useMemo(() => createEmojiLookup(emojis), [emojis]);
  const latestRequest = useRef(0);
  const unreadRequestId = useRef(0);
  const selectedItemIdRef = useRef<string | undefined>(undefined);
  const itemsRef = useRef<NotificationItem[]>([]);
  const loadMorePromiseRef = useRef<Promise<void> | null>(null);
  const viewKey = `${filter}\0${debouncedKeyword}`;
  const viewKeyRef = useRef(viewKey);

  itemsRef.current = items;
  selectedItemIdRef.current = selectedItemId;
  viewKeyRef.current = viewKey;

  const trimmedSearch = searchText.trim();
  const isKeywordTooLong = trimmedSearch.length > MAX_KEYWORD_LENGTH;
  const isSearchPending =
    !isKeywordTooLong && trimmedSearch !== debouncedKeyword;

  useEffect(() => {
    if (isKeywordTooLong) {
      setDebouncedKeyword("");
      return;
    }
    const timer = setTimeout(
      () => setDebouncedKeyword(trimmedSearch),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [isKeywordTooLong, trimmedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    loadEmojis(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setEmojis(loaded);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const requestId = ++unreadRequestId.current;
    if (auth.isChecking || !auth.user) {
      setUnreadCount(undefined);
      return;
    }
    const controller = new AbortController();
    getNotificationUnreadCount(controller.signal)
      .then((result) => {
        if (
          !controller.signal.aborted &&
          requestId === unreadRequestId.current
        ) {
          setUnreadCount(result.unread_count);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [auth.isChecking, auth.user?.id, reloadKey]);

  useEffect(() => {
    const requestId = ++latestRequest.current;
    if (auth.isChecking) return;
    if (!auth.user) {
      setItems([]);
      setPage(1);
      setTotalPages(1);
      setSelectedItemId(undefined);
      setError(undefined);
      setIsLoading(true);
      setIsLoadingMore(false);
      loadMorePromiseRef.current = null;
      return;
    }
    if (isKeywordTooLong) {
      setItems([]);
      setPage(1);
      setTotalPages(1);
      setSelectedItemId(undefined);
      setError(undefined);
      setIsLoading(false);
      setIsLoadingMore(false);
      loadMorePromiseRef.current = null;
      return;
    }

    const controller = new AbortController();
    setItems([]);
    setPage(1);
    setTotalPages(1);
    setSelectedItemId(undefined);
    setError(undefined);
    setIsLoading(true);
    setIsLoadingMore(false);
    loadMorePromiseRef.current = null;

    getNotifications(
      {
        page: 1,
        limit: PAGE_SIZE,
        type: filter !== "all" && filter !== "unread" ? filter : undefined,
        unreadOnly: filter === "unread",
        keyword: debouncedKeyword || undefined,
      },
      controller.signal,
    )
      .then((result) => {
        if (requestId !== latestRequest.current) return;
        setItems(result.list ?? []);
        setPage(result.page ?? 1);
        setTotalPages(result.total_pages ?? 1);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted || requestId !== latestRequest.current) {
          return;
        }
        setError(describeActionError(reason));
      })
      .finally(() => {
        if (requestId === latestRequest.current) setIsLoading(false);
      });

    return () => controller.abort();
  }, [
    auth.isChecking,
    auth.user?.id,
    debouncedKeyword,
    filter,
    isKeywordTooLong,
    reloadKey,
  ]);

  useEffect(() => {
    if (!updateCommandSubtitle) return;
    void updateCommandMetadata({
      subtitle:
        unreadCount !== undefined && unreadCount > 0
          ? UI.notifications.subtitleUnread(unreadCount)
          : null,
    }).catch(() => undefined);
  }, [unreadCount, updateCommandSubtitle]);

  const avatarUrls = useMemo(
    () =>
      items
        .map(notificationAvatarUrl)
        .filter((url): url is string => Boolean(url)),
    [items],
  );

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

  const markAsRead = useCallback(
    async (item: NotificationItem) => {
      if (item.is_read === true) return;
      const actionViewKey = viewKey;
      const wasUnreadFilter = filter === "unread";
      try {
        await markNotificationsRead([item.id]);
        if (viewKeyRef.current !== actionViewKey) {
          setReloadKey((value) => value + 1);
          return;
        }
        if (wasUnreadFilter) {
          setItems((previous) =>
            previous.filter((current) => current.id !== item.id),
          );
          setUnreadCount((previous) =>
            previous === undefined ? previous : Math.max(0, previous - 1),
          );
          setReloadKey((value) => value + 1);
          return;
        }
        setItems((previous) =>
          previous.map((current) =>
            current.id === item.id ? { ...current, is_read: true } : current,
          ),
        );
        setUnreadCount((previous) =>
          previous === undefined ? previous : Math.max(0, previous - 1),
        );
        const requestId = ++unreadRequestId.current;
        void getNotificationUnreadCount()
          .then((result) => {
            if (requestId === unreadRequestId.current) {
              setUnreadCount(result.unread_count);
            }
          })
          .catch(() => undefined);
      } catch (reason) {
        void showFailureToast(reason, {
          title: UI.notifications.markReadFailedTitle,
          message: describeActionError(reason),
        });
      }
    },
    [filter, viewKey],
  );

  const markAllAsRead = useCallback(async () => {
    if (unreadCount === 0) {
      await showToast({
        style: Toast.Style.Success,
        title: UI.notifications.noUnreadToast,
      });
      return;
    }
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: UI.notifications.markingAllRead,
    });
    try {
      await markNotificationsRead();
      setUnreadCount(0);
      setReloadKey((value) => value + 1);
      toast.style = Toast.Style.Success;
      toast.title = UI.notifications.allMarkedRead;
      toast.message = undefined;
    } catch (reason) {
      toast.style = Toast.Style.Failure;
      toast.title = UI.notifications.markReadFailedTitle;
      toast.message = describeActionError(reason);
    }
  }, [unreadCount]);

  const loadMore = useCallback(async () => {
    if (
      !auth.user ||
      isLoading ||
      isLoadingMore ||
      isKeywordTooLong ||
      page >= totalPages
    ) {
      return;
    }
    const pending = loadMorePromiseRef.current;
    if (pending) {
      await pending;
      return;
    }

    const requestId = latestRequest.current;
    const currentPage = page;
    const nextPage = currentPage + 1;
    const request = (async () => {
      setIsLoadingMore(true);
      try {
        const result = await getNotifications({
          page: nextPage,
          limit: PAGE_SIZE,
          type: filter !== "all" && filter !== "unread" ? filter : undefined,
          unreadOnly: filter === "unread",
          keyword: debouncedKeyword || undefined,
        });
        if (requestId !== latestRequest.current) return;

        const currentItems = itemsRef.current;
        const existingIds = new Set(currentItems.map((item) => item.id));
        const newItems = (result.list ?? []).filter(
          (item) => !existingIds.has(item.id),
        );
        const merged = [...currentItems, ...newItems];
        const resolvedPage = result.page ?? nextPage;
        const resolvedTotalPages = result.total_pages ?? totalPages;
        setItems(merged);
        setPage(resolvedPage);
        setTotalPages(
          resolvedPage <= currentPage ? currentPage : resolvedTotalPages,
        );
        if (selectedItemIdRef.current === "loading-more") {
          const nextId = newItems[0]?.id ?? merged.at(-1)?.id;
          selectedItemIdRef.current = nextId;
          setSelectedItemId(nextId);
        }
      } catch (reason) {
        if (requestId !== latestRequest.current) return;
        void showFailureToast(reason, {
          title: UI.notifications.loadMoreFailed,
          message: describeActionError(reason),
        });
      } finally {
        if (requestId === latestRequest.current) setIsLoadingMore(false);
      }
    })();

    loadMorePromiseRef.current = request;
    try {
      await request;
    } finally {
      if (loadMorePromiseRef.current === request) {
        loadMorePromiseRef.current = null;
      }
    }
  }, [
    auth.user,
    debouncedKeyword,
    filter,
    isKeywordTooLong,
    isLoading,
    isLoadingMore,
    page,
    totalPages,
  ]);

  const hasMore = page < totalPages;
  const lastItemId = items.at(-1)?.id;

  const handleSelectionChange = useCallback(
    (id: string | null) => {
      const nextId = id ?? undefined;
      selectedItemIdRef.current = nextId;
      setSelectedItemId(nextId);
      if (
        nextId &&
        nextId === lastItemId &&
        hasMore &&
        !isLoading &&
        !isLoadingMore
      ) {
        void loadMore();
      }
    },
    [hasMore, isLoading, isLoadingMore, lastItemId, loadMore],
  );

  if (auth.isChecking && !auth.user) {
    return (
      <FullscreenLoadingView
        {...(showNavigationTitle
          ? { navigationTitle: UI.notifications.navigationTitle }
          : {})}
        title={UI.notifications.checkingSignIn}
      />
    );
  }

  if (!auth.user) {
    return (
      <List
        {...(showNavigationTitle
          ? { navigationTitle: UI.notifications.navigationTitle }
          : {})}
      >
        <List.EmptyView
          icon={Icon.Bell}
          title={UI.notifications.signInRequired}
          actions={
            <ActionPanel>
              <Action
                title={
                  auth.isLoggingIn
                    ? UI.browse.waitingForAuthorization
                    : UI.notifications.signIn
                }
                icon={Icon.Key}
                onAction={auth.login}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const unreadLabel =
    unreadCount !== undefined
      ? UI.notifications.unreadSummary(unreadCount)
      : undefined;
  const navigationTitle =
    unreadCount !== undefined && unreadCount > 0
      ? UI.notifications.navigationTitleUnread(unreadCount)
      : UI.notifications.navigationTitle;
  const emptyTitle = isKeywordTooLong
    ? UI.notifications.searchTooLongTitle
    : error
      ? UI.notifications.loadFailedTitle
      : trimmedSearch
        ? UI.notifications.noSearchResults
        : filter === "unread"
          ? UI.notifications.noUnread
          : UI.notifications.noNotifications;
  const emptyDescription = isKeywordTooLong
    ? UI.notifications.searchTooLongDescription
    : error
      ? error
      : trimmedSearch
        ? UI.notifications.noSearchResultsDescription(trimmedSearch)
        : filter === "unread"
          ? UI.notifications.noUnreadDescription
          : UI.notifications.noNotificationsDescription;

  return (
    <List
      {...(showNavigationTitle ? { navigationTitle } : {})}
      isLoading={isLoading || isSearchPending || isLoadingMore}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={UI.notifications.searchPlaceholder}
      searchBarAccessory={
        <List.Dropdown
          tooltip={UI.notifications.filterTooltip}
          value={filter}
          onChange={(value) => setFilter(value as NotificationFilter)}
        >
          <List.Dropdown.Section title={UI.notifications.quickFilters}>
            <List.Dropdown.Item
              value="all"
              title={UI.notifications.filterAll}
              icon={Icon.Bell}
            />
            <List.Dropdown.Item
              value="unread"
              title={UI.notifications.filterUnread}
              icon={Icon.CircleFilled}
            />
          </List.Dropdown.Section>
          <List.Dropdown.Section title={UI.notifications.typeFilters}>
            {NOTIFICATION_TYPES.map((type) => {
              const meta = typeMeta(type);
              return (
                <List.Dropdown.Item
                  key={type}
                  value={type}
                  title={meta.label}
                  icon={meta.icon}
                />
              );
            })}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
      selectedItemId={selectedItemId}
      onSelectionChange={handleSelectionChange}
    >
      {(isLoading || isSearchPending) && items.length === 0 ? (
        <List.EmptyView icon={Icon.Clock} title={UI.notifications.loading} />
      ) : error || isKeywordTooLong || items.length === 0 ? (
        <List.EmptyView
          icon={
            error
              ? Icon.Warning
              : isKeywordTooLong
                ? Icon.MagnifyingGlass
                : filter === "unread"
                  ? Icon.CheckCircle
                  : Icon.Bell
          }
          title={emptyTitle}
          description={emptyDescription}
          actions={
            <ActionPanel>
              <Action
                title={UI.common.retry}
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
              {!error &&
              !isKeywordTooLong &&
              (unreadCount === undefined || unreadCount > 0) ? (
                <Action
                  title={UI.notifications.markAllRead}
                  icon={Icon.CheckCircle}
                  onAction={markAllAsRead}
                />
              ) : null}
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={unreadLabel}>
          {items.map((item) => {
            const target = notificationTarget(item);
            return (
              <List.Item
                key={item.id}
                id={item.id}
                icon={notificationIcon(item, avatarSources)}
                title={notificationTitle(item)}
                subtitle={notificationSummary(item, emojiLookup)}
                keywords={notificationKeywords(item, emojiLookup)}
                accessories={[
                  ...(item.is_read === true
                    ? []
                    : [
                        {
                          icon: {
                            source: Icon.CircleFilled,
                            tintColor: "#F38980",
                          },
                          tooltip: UI.notifications.unread,
                        },
                      ]),
                  {
                    text: formatRelativeTime(item.created_at),
                    tooltip: formatDateTime(item.created_at),
                  },
                ]}
                actions={
                  <NotificationActions
                    auth={auth}
                    item={item}
                    target={target}
                    unreadCount={unreadCount}
                    hasMore={hasMore}
                    onMarkAsRead={markAsRead}
                    onMarkAllAsRead={markAllAsRead}
                    onRefresh={refresh}
                    onLoadMore={loadMore}
                  />
                }
              />
            );
          })}
          {isLoadingMore ? (
            <List.Item
              key="loading-more"
              id="loading-more"
              icon={Icon.CircleProgress}
              title={UI.notifications.loadingMore}
            />
          ) : null}
        </List.Section>
      )}
    </List>
  );
}
