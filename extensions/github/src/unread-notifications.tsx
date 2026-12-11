import {
  Color,
  getPreferenceValues,
  Icon,
  Image,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  openExtensionPreferences,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";

import { getGitHubClient } from "./api/githubClient";
import { getBoundedPreferenceNumber } from "./components/Menu";
import {
  getGitHubIcon,
  getGitHubURL,
  getNotificationIcon,
  getNotificationSubtitle,
  getNotificationTooltip,
  Notification,
} from "./helpers/notifications";
import { withGitHubClient } from "./helpers/withGithubClient";
import { getGitHubHost } from "./helpers/github-host-preference";
import { useViewer } from "./hooks/useViewer";

const preferences = getPreferenceValues<Preferences.UnreadNotifications>();

type NotificationWithIcon = Notification & { icon?: { value: Image; tooltip: string } };

// launchCommand rejects when the Notifications command is disabled, so say so instead of failing silently.
async function openNotificationsCommand() {
  try {
    await launchCommand({ name: "notifications", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Notifications" });
  }
}

function UnreadNotifications() {
  const { octokit } = getGitHubClient();

  const viewer = useViewer();

  const repositoryListArray = useMemo(() => {
    if (!preferences.repositoryList) return [];
    return preferences.repositoryList
      .split(",")
      .map((repo) => repo.trim())
      .filter((repo) => repo.length > 0);
  }, [preferences.repositoryList]);

  // The preference is free text, so a value like 1.5 is possible; a whole number keeps the list and "more" count aligned.
  const maxItems = Math.floor(getBoundedPreferenceNumber({ name: "maxitems" }));

  const { data, isLoading, mutate } = useCachedPromise(async (): Promise<NotificationWithIcon[]> => {
    const notificationsPage = await octokit.paginate(octokit.activity.listNotificationsForAuthenticatedUser, {
      per_page: 50,
    });
    let notifications = notificationsPage;

    if (preferences.repositoryFilterMode !== "all" && repositoryListArray.length > 0) {
      if (preferences.repositoryFilterMode === "include") {
        notifications = notifications.filter((notification) =>
          repositoryListArray.some((repo) => repo.toLowerCase() === notification.repository.full_name.toLowerCase()),
        );
      } else {
        notifications = notifications.filter(
          (notification) =>
            !repositoryListArray.some((repo) => repo.toLowerCase() === notification.repository.full_name.toLowerCase()),
        );
      }
    }

    // Each status icon costs a GitHub request, so resolve them only for the notifications the menu shows.
    const shown = await Promise.all(
      notifications.slice(0, maxItems).map(async (notification: Notification) => {
        const icon = await getNotificationIcon(notification);
        return { ...notification, icon };
      }),
    );
    return [...shown, ...notifications.slice(maxItems)];
  });

  const hasUnread = data && data.length > 0;

  async function markAllNotificationsAsRead() {
    try {
      await mutate(octokit.activity.markNotificationsAsRead(), {
        optimisticUpdate() {
          return [];
        },
      });
      showToast({ style: Toast.Style.Success, title: "Marked all notifications as read" });
    } catch {
      showToast({ style: Toast.Style.Failure, title: "Could not mark all notifications as read" });
    }
  }

  async function openNotification(notification: Notification) {
    try {
      const openAndMarkNotificationAsRead = async () => {
        if (notification.subject.type === "RepositoryInvitation") {
          open(`${notification.repository.html_url}/invitations`);
        } else {
          await open(await getGitHubURL(notification, viewer?.id));
          await octokit.activity.markThreadAsRead({ thread_id: parseInt(notification.id) });
        }
      };

      await mutate(openAndMarkNotificationAsRead(), {
        optimisticUpdate(data) {
          return data?.filter((n: Notification) => n.id !== notification.id) ?? [];
        },
      });
    } catch {
      showToast({ style: Toast.Style.Failure, title: "Could not open notification" });
    }
  }

  async function markNotificationAsRead(notification: Notification) {
    try {
      await mutate(octokit.activity.markThreadAsRead({ thread_id: parseInt(notification.id) }), {
        optimisticUpdate(data) {
          return data?.filter((n: Notification) => n.id !== notification.id) ?? [];
        },
      });
    } catch {
      showToast({ style: Toast.Style.Failure, title: "Could not mark notification as read" });
    }
  }

  if (!preferences.alwaysShow && !isLoading && data && data.length === 0) {
    return null;
  }

  return (
    <MenuBarExtra
      icon={getGitHubIcon(hasUnread)}
      title={preferences.showUnreadCount && hasUnread ? String(data.length) : undefined}
      isLoading={isLoading}
    >
      <MenuBarExtra.Item
        icon={getGitHubIcon()}
        title="Open GitHub Notifications"
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={() => open(`${getGitHubHost().webUrl}/notifications`)}
      />

      <MenuBarExtra.Section>
        {hasUnread ? (
          data.slice(0, maxItems).map((notification: NotificationWithIcon) => {
            const title = notification.subject.title;
            const updatedAt = new Date(notification.updated_at);
            const tooltip = getNotificationTooltip(updatedAt);
            // The status colors match the Notifications command; icons without one keep the text color so they
            // stay visible in light mode. A notification that moved up after one was marked as read has no icon
            // until the refetch.
            const icon = notification.icon
              ? { ...notification.icon.value, tintColor: notification.icon.value.tintColor ?? Color.PrimaryText }
              : { source: Icon.Bell, tintColor: Color.PrimaryText };
            return (
              <MenuBarExtra.Item
                key={notification.id}
                icon={icon}
                title={title}
                subtitle={getNotificationSubtitle(notification)}
                tooltip={tooltip}
                onAction={() => openNotification(notification)}
                alternate={
                  <MenuBarExtra.Item
                    icon={icon}
                    title={title}
                    subtitle="Mark as Read"
                    tooltip={tooltip}
                    onAction={() => markNotificationAsRead(notification)}
                  />
                }
              />
            );
          })
        ) : (
          <MenuBarExtra.Item title="No Unread Notifications" />
        )}
        {hasUnread && data.length > maxItems ? (
          <MenuBarExtra.Item title={`... ${data.length - maxItems} more`} onAction={openNotificationsCommand} />
        ) : null}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        {hasUnread ? (
          <MenuBarExtra.Item
            title="Mark All as Read"
            icon={Icon.Checkmark}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "i" },
              Windows: { modifiers: ["ctrl"], key: "i" },
            }}
            onAction={markAllNotificationsAsRead}
          />
        ) : null}
        <MenuBarExtra.Item
          title="View All Notifications"
          icon={Icon.Eye}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
          onAction={openNotificationsCommand}
        />

        <MenuBarExtra.Item
          title="Configure Command"
          icon={Icon.Gear}
          shortcut={{
            macOS: { modifiers: ["cmd"], key: "," },
            Windows: { modifiers: ["ctrl"], key: "," },
          }}
          onAction={openCommandPreferences}
          alternate={
            <MenuBarExtra.Item title="Configure Extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
          }
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

export default withGitHubClient(UnreadNotifications);
