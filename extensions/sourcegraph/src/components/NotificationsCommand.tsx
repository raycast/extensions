import { Action, ActionPanel, getPreferenceValues, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { DateTime } from "luxon";

import { Sourcegraph, instanceName } from "../sourcegraph";
import {
  dismissNotification,
  fetchNotifications,
  NotificationSource,
  refreshMenuBar,
} from "../sourcegraph/notifications";
import { notificationLinkLabel, notificationURL, plainText, severityIcons, unsupportedMessage } from "./notifications";
import { checkHasNotifications } from "../sourcegraph/version";
import { copyShortcut, deleteShortcut, refreshShortcut } from "./shortcuts";
import ExpandableToast from "./ExpandableToast";
import { useTelemetry } from "../hooks/telemetry";

/**
 * NotificationsCommand lists the viewer's undismissed notifications.
 */
export default function NotificationsCommand({ src }: { src: Sourcegraph }) {
  const { recorder } = useTelemetry(src);
  useEffect(() => recorder.recordEvent("notifications", "start"), []);

  const { push } = useNavigation();
  const [source, setSource] = useState<NotificationSource>("all");
  const onError = (error: Error) => {
    ExpandableToast(push, "Unexpected error", "Get notifications failed", error.message).show();
  };
  const support = usePromise(checkHasNotifications, [src.instance, getPreferenceValues<Preferences>()], { onError });
  const { data, isLoading, error, revalidate, mutate } = usePromise(fetchNotifications, [src, source, 50], {
    execute: !!support.data?.supported,
    onError,
  });
  const notifications = data?.notifications ?? [];

  async function dismiss(id: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Dismissing notification..." });
    try {
      await mutate(dismissNotification(src, id), {
        optimisticUpdate: (d) => (d ? { ...d, notifications: d.notifications.filter((n) => n.id !== id) } : null),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Notification dismissed";
      await refreshMenuBar();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to dismiss notification";
      toast.message = String(err);
    }
  }

  return (
    <List
      isLoading={support.isLoading || isLoading}
      isShowingDetail={notifications.length > 0}
      searchBarPlaceholder={`Filter notifications on ${instanceName(src)}`}
      searchBarAccessory={
        <List.Dropdown tooltip="Notifications" storeValue onChange={(v) => setSource(v as NotificationSource)}>
          <List.Dropdown.Item title="All Notifications" value="all" />
          <List.Dropdown.Item title="Personal Notifications" value="personal" />
          <List.Dropdown.Item title="Administrator Notifications" value="site" />
        </List.Dropdown>
      }
    >
      {support.data && !support.data.supported ? (
        <List.EmptyView
          icon={Icon.ArrowUpCircle}
          {...unsupportedMessage(instanceName(src) || src.instance, support.data.version)}
        />
      ) : (error || support.error) && !data ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load notifications"
          description={(error ?? support.error)?.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => (support.error ? support.revalidate() : revalidate())}
              />
            </ActionPanel>
          }
        />
      ) : source === "site" && data && !data.canSeeSiteNotifications ? (
        <List.EmptyView
          icon={Icon.Lock}
          title="No administrator notifications"
          description="Only administrators see administrator notifications."
        />
      ) : (
        <List.EmptyView icon={Icon.Bell} title="All caught up" description="You have no new notifications." />
      )}
      {notifications.map((n) => {
        const url = notificationURL(src.instance, n);
        const occurred = DateTime.fromISO(n.lastOccurredAt);
        return (
          <List.Item
            key={n.id}
            title={n.title}
            icon={severityIcons[n.severity]}
            keywords={[plainText(n.message)]}
            detail={
              <List.Item.Detail
                markdown={`## ${n.title}\n\n${n.message}`}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Last occurred"
                      text={occurred.toLocaleString(DateTime.DATETIME_MED)}
                    />
                    <List.Item.Detail.Metadata.Link
                      title="Link"
                      text={notificationLinkLabel(src.instance, n)}
                      target={url}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser url={url} />
                <Action.CopyToClipboard title="Copy Link" content={url} shortcut={copyShortcut} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={refreshShortcut} onAction={revalidate} />
                <Action
                  title="Dismiss"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={deleteShortcut}
                  onAction={() => dismiss(n.id)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
