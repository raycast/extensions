import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { getBoardPortalUrl, getPortalPageUrl } from "./api/client";
import {
  FBNotification,
  listNotifications,
  markNotificationRead,
} from "./api/extras";
import { stripHtml } from "./utils/format";
import { tr } from "./utils/i18n";
import { refreshMenuBarTimer } from "./utils/timer";

export default function Command() {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const {
    data: notifications = [],
    isLoading,
    revalidate,
  } = useCachedPromise(async () => listNotifications(1, 50), []);

  const filtered =
    filter === "unread" ? notifications.filter((n) => !n.read) : notifications;

  const unreadCount = notifications.filter((n) => !n.read).length;

  async function handleMarkRead(n: FBNotification, openBrowser = false) {
    try {
      if (!n.read) {
        await markNotificationRead(n.id);
        await refreshMenuBarTimer();
        revalidate();
      }
      if (openBrowser && n.task) {
        await open(getBoardPortalUrl(Number(n.task.board_id), n.task.id));
      } else if (!n.read) {
        await showToast({
          style: Toast.Style.Success,
          title: tr("Marked as read", "已标记为已读"),
        });
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Failed to mark as read", "标记已读失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function handleMarkAllRead() {
    try {
      await markNotificationRead();
      await refreshMenuBarTimer();
      await showToast({
        style: Toast.Style.Success,
        title: tr("All notifications marked as read", "所有通知已标为已读"),
      });
      revalidate();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: tr("Action failed", "操作失败"),
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${tr("Notifications", "通知中心")}${unreadCount > 0 ? tr(` (${unreadCount} unread)`, ` (${unreadCount} 未读)`) : ""}`}
      searchBarPlaceholder={tr("Search notifications…", "搜索通知…")}
      searchBarAccessory={
        <List.Dropdown
          tooltip={tr("Filter Notifications", "筛选通知")}
          value={filter}
          onChange={(v) => setFilter(v as "all" | "unread")}
        >
          <List.Dropdown.Item
            title={tr(
              `All (${notifications.length})`,
              `全部通知 (${notifications.length})`,
            )}
            value="all"
          />
          <List.Dropdown.Item
            title={tr(`Unread (${unreadCount})`, `仅未读 (${unreadCount})`)}
            value="unread"
          />
        </List.Dropdown>
      }
    >
      {filtered.length === 0 && !isLoading ? (
        <List.EmptyView
          title={
            filter === "unread"
              ? tr("No unread notifications", "没有未读通知")
              : tr("No notifications", "暂无通知")
          }
          icon={Icon.Bell}
          actions={
            <ActionPanel>
              <Action
                title={tr("Refresh", "刷新")}
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action.OpenInBrowser
                title={tr(
                  "Open FluentBoards in Browser",
                  "在浏览器打开 FluentBoards",
                )}
                url={getPortalPageUrl("dashboard")}
              />
            </ActionPanel>
          }
        />
      ) : (
        filtered.map((n) => {
          const actor = n.activitist?.display_name ?? tr("System", "系统");
          const desc = stripHtml(n.description);
          const taskTitle = n.task?.title;
          const boardTitle = n.task?.board?.title;
          const url = n.task
            ? getBoardPortalUrl(Number(n.task.board_id), n.task.id)
            : getPortalPageUrl("dashboard");

          return (
            <List.Item
              key={n.id}
              title={taskTitle ? `${actor}: ${taskTitle}` : `${actor} ${desc}`}
              subtitle={taskTitle ? desc : undefined}
              icon={{
                source: n.read ? Icon.BellDisabled : Icon.Bell,
                tintColor: n.read ? Color.SecondaryText : Color.Blue,
              }}
              accessories={[
                ...(!n.read
                  ? [
                      {
                        tag: {
                          value: tr("Unread", "未读"),
                          color: Color.Blue,
                        },
                      },
                    ]
                  : []),
                ...(boardTitle ? [{ tag: boardTitle }] : []),
                ...(n.created_at ? [{ text: n.created_at.slice(0, 16) }] : []),
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={tr("Open Task & Mark Read", "打开任务并标为已读")}
                    icon={Icon.Globe}
                    onAction={() => handleMarkRead(n, true)}
                  />
                  {!n.read && (
                    <Action
                      title={tr("Mark as Read", "仅标记为已读")}
                      icon={Icon.Check}
                      shortcut={{ modifiers: ["cmd"], key: "e" }}
                      onAction={() => handleMarkRead(n, false)}
                    />
                  )}
                  {unreadCount > 0 && (
                    <Action
                      title={tr("Mark All as Read", "全部标记为已读")}
                      icon={Icon.CheckCircle}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                      onAction={handleMarkAllRead}
                    />
                  )}
                  <Action.OpenInBrowser
                    title={tr("Open in Browser", "在浏览器打开")}
                    url={url}
                    shortcut={{ modifiers: ["cmd"], key: "o" }}
                  />
                  <Action
                    title={tr("Refresh", "刷新")}
                    icon={Icon.ArrowClockwise}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
