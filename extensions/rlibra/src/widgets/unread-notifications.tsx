import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  open,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type Emoji,
  type NotificationItem,
  ApiError,
  describeActionError,
  getNotifications,
  markNotificationsRead,
} from "../lib/api";
import { AuthExpiredError, login } from "../lib/auth";
import { loadCircularAvatars } from "../lib/avatars";
import { SITE_URL } from "../lib/constants";
import { createEmojiLookup, loadEmojis } from "../lib/emojis";
import { formatDateTime, formatRelativeTime } from "../lib/format";
import {
  type NotificationTarget,
  notificationAvatarUrl,
  notificationIcon,
  notificationSummary,
  notificationTarget,
  notificationTitle,
} from "../lib/notifications";
import { UI } from "../lib/strings";

const MAX_WIDGET_ITEMS = 12;

function isSignedOutError(error: unknown): boolean {
  return (
    error instanceof AuthExpiredError ||
    (error instanceof ApiError &&
      (error.status === 401 || error.code === "insufficient_scope"))
  );
}

function isExternalTarget(target: NotificationTarget): boolean {
  return Boolean(
    target.url && !target.url.startsWith(SITE_URL) && !target.username,
  );
}

function targetActionTitle(target: NotificationTarget): string {
  if (target.username) return UI.notifications.openProfile;
  return isExternalTarget(target)
    ? UI.notifications.openLink
    : UI.common.openOn2Libra;
}

export default function UnreadNotificationsWidget() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const [avatarSources, setAvatarSources] = useState<Record<string, string>>(
    {},
  );
  const [isSignedOut, setIsSignedOut] = useState(false);
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);
  const requestIdRef = useRef(0);
  const emojiLookup = useMemo(() => createEmojiLookup(emojis), [emojis]);

  const load = useCallback(async (signal?: AbortSignal): Promise<unknown> => {
    const requestId = ++requestIdRef.current;
    try {
      const result = await getNotifications(
        { page: 1, limit: MAX_WIDGET_ITEMS, unreadOnly: true },
        signal,
      );
      if (requestId !== requestIdRef.current) return undefined;
      setItems(
        (result.list ?? [])
          .filter((item) => item.is_read !== true)
          .slice(0, MAX_WIDGET_ITEMS),
      );
      setIsSignedOut(false);
      setError(undefined);
      return undefined;
    } catch (reason) {
      if (signal?.aborted || requestId !== requestIdRef.current) {
        return undefined;
      }
      if (isSignedOutError(reason)) {
        setItems([]);
        setIsSignedOut(true);
        setError(undefined);
        return undefined;
      }
      setError(describeActionError(reason));
      return reason;
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    loadEmojis(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setEmojis(loaded);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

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
    loadCircularAvatars(avatarUrls, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted || Object.keys(loaded).length === 0) {
          return;
        }
        setAvatarSources((previous) => ({ ...previous, ...loaded }));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [avatarUrls]);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    const reason = await load();
    if (reason) {
      await showFailureToast(reason, {
        title: UI.widgets.loadFailedTitle,
        message: describeActionError(reason),
      });
    }
  }, [load]);

  const signIn = useCallback(async () => {
    try {
      await login();
      setIsLoading(true);
      await load();
    } catch (reason) {
      await showFailureToast(reason, {
        title: UI.auth.loginFailedTitle,
        message: describeActionError(reason),
      });
    }
  }, [load]);

  const markAsRead = useCallback(
    async (item: NotificationItem) => {
      if (item.is_read === true) return;
      setItems((previous) =>
        previous.filter((current) => current.id !== item.id),
      );
      try {
        await markNotificationsRead([item.id]);
      } catch (reason) {
        await showFailureToast(reason, {
          title: UI.notifications.markReadFailedTitle,
          message: describeActionError(reason),
        });
        await load();
      }
    },
    [load],
  );

  const openNotification = useCallback(
    async (item: NotificationItem, target: NotificationTarget) => {
      if (!target.shortId) return;
      try {
        await launchCommand({
          name: "browse-posts",
          type: LaunchType.UserInitiated,
          context: { shortId: target.shortId },
        });
        await markAsRead(item);
      } catch (reason) {
        await showFailureToast(reason, {
          title: UI.widgets.openFailedTitle,
          message: describeActionError(reason),
        });
      }
    },
    [markAsRead],
  );

  const openUrlNotification = useCallback(
    async (item: NotificationItem, target: NotificationTarget) => {
      if (!target.url) return;
      try {
        await open(target.url);
        await markAsRead(item);
      } catch (reason) {
        await showFailureToast(reason, {
          title: UI.widgets.openFailedTitle,
          message: describeActionError(reason),
        });
      }
    },
    [markAsRead],
  );

  const openNotifications = useCallback(async () => {
    try {
      await launchCommand({
        name: "notifications",
        type: LaunchType.UserInitiated,
      });
    } catch (reason) {
      await showFailureToast(reason, {
        title: UI.widgets.openFailedTitle,
        message: describeActionError(reason),
      });
    }
  }, []);

  const hasData = items.length > 0;
  const emptyTitle =
    isLoading && !hasData
      ? UI.widgets.checking
      : error && !hasData
        ? UI.widgets.loadFailedTitle
        : isSignedOut
          ? UI.widgets.signedOutTitle
          : UI.notifications.noUnread;
  const emptySubtitle =
    isLoading && !hasData
      ? undefined
      : error && !hasData
        ? error
        : isSignedOut
          ? UI.widgets.signedOutSubtitle
          : UI.notifications.noUnreadDescription;
  const primaryAction = isSignedOut ? (
    <Action title={UI.notifications.signIn} icon={Icon.Key} onAction={signIn} />
  ) : error && !hasData ? (
    <Action
      title={UI.common.retry}
      icon={Icon.ArrowClockwise}
      onAction={refresh}
    />
  ) : (
    <Action
      title={UI.widgets.openNotifications}
      icon={Icon.Bell}
      onAction={openNotifications}
    />
  );

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {primaryAction}
          {!isSignedOut ? (
            <Action
              title={UI.widgets.openNotifications}
              icon={Icon.Bell}
              onAction={openNotifications}
            />
          ) : null}
          <Action
            title={UI.common.refresh}
            icon={Icon.ArrowClockwise}
            onAction={refresh}
          />
        </ActionPanel>
      }
    >
      {hasData ? (
        items.map((item) => {
          const target = notificationTarget(item);
          const summary = notificationSummary(item, emojiLookup);
          const heading = notificationTitle(item);
          const itemPrimaryAction = target.shortId ? (
            <Action
              title={UI.notifications.openPost}
              icon={Icon.Eye}
              onAction={() => openNotification(item, target)}
            />
          ) : target.url ? (
            <Action
              title={targetActionTitle(target)}
              icon={target.username ? Icon.Person : Icon.Globe}
              onAction={() => openUrlNotification(item, target)}
            />
          ) : (
            <Action
              title={UI.notifications.markRead}
              icon={Icon.CheckCircle}
              onAction={() => markAsRead(item)}
            />
          );

          return (
            <Widget.List.Item
              key={item.id}
              id={item.id}
              icon={notificationIcon(item, avatarSources)}
              title={summary ?? heading}
              subtitle={summary ? heading : undefined}
              accessories={[
                {
                  text: formatRelativeTime(item.created_at),
                  tooltip: formatDateTime(item.created_at),
                },
              ]}
              actions={
                <ActionPanel>
                  {itemPrimaryAction}
                  {target.shortId && target.url ? (
                    <Action
                      title={UI.common.openOn2Libra}
                      icon={Icon.Globe}
                      onAction={() => openUrlNotification(item, target)}
                    />
                  ) : null}
                  {target.shortId || target.url ? (
                    <Action
                      title={UI.notifications.markRead}
                      icon={Icon.CheckCircle}
                      onAction={() => markAsRead(item)}
                    />
                  ) : null}
                  <Action
                    title={UI.widgets.openNotifications}
                    icon={Icon.Bell}
                    onAction={openNotifications}
                  />
                  <Action
                    title={UI.common.refresh}
                    icon={Icon.ArrowClockwise}
                    onAction={refresh}
                  />
                </ActionPanel>
              }
            />
          );
        })
      ) : (
        <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      )}
    </Widget.List>
  );
}
