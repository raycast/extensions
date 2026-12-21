import {
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { DateTime } from "luxon";

import { dismissFromInbox, loadInbox, signIn, withoutNotification } from "../sourcegraph/notifications";
import { instanceURL, notificationURL, plainText, severityIcons, unsupportedMessage } from "./notifications";

/**
 * NotificationsMenuBarCommand shows the viewer's undismissed notifications in the menu bar.
 */
export default function NotificationsMenuBarCommand() {
  const { notificationSource } = getPreferenceValues<Preferences.NotificationsMenuBarInstance>();
  const { customInstanceToken } = getPreferenceValues<Preferences>();
  const { data, isLoading, revalidate, mutate } = useCachedPromise(loadInbox, [notificationSource]);
  const notifications = data?.status === "ok" ? data.notifications : [];

  async function dismiss(id: string) {
    // A failed dismissal restores the item, which is enough feedback here.
    await mutate(dismissFromInbox(id), { optimisticUpdate: (inbox) => withoutNotification(inbox, id) }).catch(() => {});
  }

  const signInItem = (name: string) => (
    <MenuBarExtra.Item
      title={`Sign In to ${name}`}
      icon={Icon.LockUnlocked}
      onAction={async () => {
        await signIn();
        // Unlike revalidate, mutate keeps the command loaded until the inbox reloads.
        await mutate();
      }}
    />
  );
  let status: React.ReactNode = null;
  if (data?.status === "error") {
    // Without an access token, the extension signs in with OAuth, whose session may have been revoked.
    status = (
      <>
        <MenuBarExtra.Item
          title="Retry Loading Notifications"
          icon={Icon.ArrowClockwise}
          tooltip={data.message}
          onAction={revalidate}
        />
        {!customInstanceToken && signInItem("Sourcegraph")}
      </>
    );
  } else if (data?.status === "signed-out") {
    status = data.canSignIn ? (
      signInItem(data.name)
    ) : (
      <MenuBarExtra.Item title="Add Access Token" icon={Icon.Gear} onAction={openExtensionPreferences} />
    );
  } else if (data?.status === "unsupported") {
    const { title, description } = unsupportedMessage(data.name, data.version);
    status = <MenuBarExtra.Item title={title} tooltip={description} />;
  } else if (data && notifications.length === 0) {
    status = (
      <MenuBarExtra.Item
        title={
          notificationSource === "site" && !data.siteAdmin
            ? "Only administrators see administrator notifications"
            : "All caught up"
        }
      />
    );
  }

  return (
    <MenuBarExtra
      icon={{ source: "logo-bw.png", tintColor: Color.PrimaryText }}
      title={data?.status === "ok" && data.totalCount > 0 ? String(data.totalCount) : undefined}
      tooltip="Sourcegraph notifications"
      isLoading={isLoading}
    >
      {status}
      {data?.status === "ok" && notifications.length > 0 && (
        <MenuBarExtra.Section title="Hold ⌥ to dismiss">
          {notifications.map((n) => (
            <MenuBarExtra.Item
              key={n.id}
              icon={severityIcons[n.severity]}
              title={n.title}
              subtitle={DateTime.fromISO(n.lastOccurredAt).toRelative({ style: "short" }) ?? undefined}
              tooltip={plainText(n.message)}
              onAction={() => open(notificationURL(data.instance, n))}
              alternate={
                <MenuBarExtra.Item
                  icon={Icon.XMarkCircle}
                  title={`Dismiss: ${n.title}`}
                  onAction={() => dismiss(n.id)}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open All Notifications"
          icon={Icon.List}
          onAction={() => launchCommand({ name: "notificationsInstance", type: LaunchType.UserInitiated })}
        />
        {data && (
          <MenuBarExtra.Item
            title="Open Sourcegraph"
            icon={Icon.Globe}
            onAction={() => open(instanceURL(data.instance))}
          />
        )}
        <MenuBarExtra.Item
          title="Configure Menu Bar"
          icon={Icon.Gear}
          shortcut={{ modifiers: ["cmd"], key: "," }}
          onAction={openCommandPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
