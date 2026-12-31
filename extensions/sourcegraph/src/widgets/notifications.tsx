import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  openExtensionPreferences,
  showHUD,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { DateTime } from "luxon";

import {
  dismissFromInbox,
  loadInbox,
  openNotificationsCommand,
  refreshMenuBar,
  signIn,
  withoutNotification,
} from "../sourcegraph/notifications";
import {
  instanceURL,
  notificationURL,
  plainText,
  severityIcons,
  unsupportedMessage,
} from "../components/notifications";

export default function Notifications() {
  const { notificationSource, showDescriptions, showTimestamps } =
    getPreferenceValues<Preferences.Widgets.Notifications>();
  const { customInstanceToken } = getPreferenceValues<Preferences>();
  const { data, isLoading, revalidate, mutate } = useCachedPromise(loadInbox, [notificationSource]);

  async function dismiss(id: string) {
    try {
      await mutate(dismissFromInbox(id), { optimisticUpdate: (inbox) => withoutNotification(inbox, id) });
    } catch {
      await showHUD("Could Not Dismiss Notification");
      return;
    }
    await refreshMenuBar();
  }

  const signInAction = (
    <Action
      title="Sign In"
      icon={Icon.LockUnlocked}
      onAction={async () => {
        await signIn();
        // Unlike revalidate, mutate keeps the widget loaded until the inbox reloads.
        await mutate();
      }}
    />
  );
  const preferencesAction = <Action title="Open Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;
  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;
  let actions: React.ReactNode;
  if (data?.status === "signed-out") {
    actions = <ActionPanel>{data.canSignIn ? signInAction : preferencesAction}</ActionPanel>;
  } else if (data?.status === "error") {
    // Without an access token, the extension signs in with OAuth.
    actions = (
      <ActionPanel>
        {refreshAction}
        {!customInstanceToken && signInAction}
        {preferencesAction}
      </ActionPanel>
    );
  } else {
    actions = (
      <ActionPanel>
        <Action title="Open All Notifications" icon={Icon.List} onAction={openNotificationsCommand} />
        {data && <Action.OpenInBrowser title="Open Sourcegraph" url={instanceURL(data.instance)} />}
        {refreshAction}
      </ActionPanel>
    );
  }
  let emptyState: Widget.EmptyState.Props;
  if (data?.status === "error") {
    emptyState = { title: "Couldn't load notifications", subtitle: data.message };
  } else if (data?.status === "signed-out") {
    emptyState = {
      title: "Signed out",
      subtitle: data.canSignIn
        ? `Sign in to ${data.name} to see your notifications`
        : "Add an access token in the extension preferences",
    };
  } else if (data?.status === "unsupported") {
    const { title, description } = unsupportedMessage(data.name, data.version);
    emptyState = { title, subtitle: description };
  } else if (notificationSource === "site" && data && !data.canSeeSiteNotifications) {
    emptyState = {
      title: "No administrator notifications",
      subtitle: "Only administrators see administrator notifications",
    };
  } else {
    emptyState = { title: "All caught up", subtitle: data ? `No new notifications on ${data.name}` : undefined };
  }

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={actions}>
      <Widget.EmptyState {...emptyState} />
      {data?.status === "ok" &&
        data.notifications.map((n) => {
          const occurred = DateTime.fromISO(n.lastOccurredAt);
          return (
            <Widget.List.Item
              key={n.id}
              id={n.id}
              title={n.title}
              subtitle={showDescriptions ? plainText(n.message) : undefined}
              icon={severityIcons[n.severity]}
              accessories={
                showTimestamps
                  ? [
                      {
                        text: occurred.toRelative({ style: "short" }) ?? "",
                        tooltip: occurred.toLocaleString(DateTime.DATETIME_MED),
                      },
                    ]
                  : undefined
              }
              actions={
                <ActionPanel>
                  {/* Sourcegraph dismisses notifications when their page is viewed. Dismiss is only
                      offered on cards that show a single item. */}
                  <Action.OpenInBrowser url={notificationURL(data.instance, n)} />
                  <Action
                    title="Dismiss"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    onAction={() => dismiss(n.id)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
