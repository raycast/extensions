import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePhoneStatus } from "../lib/hooks";
import { launchSefirah, relativeTime } from "../lib/sefirah";

function open(name: string) {
  return () => launchCommand({ name, type: LaunchType.UserInitiated });
}

export default function PhoneOverviewWidget() {
  const { data, error, isLoading, revalidate } = usePhoneStatus({ silent: true });

  const common = (
    <>
      <Action title="Open Sefirah" icon={Icon.Mobile} onAction={launchSefirah} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </>
  );

  if (error || !data) {
    return (
      <Widget.Stats isLoading={isLoading} actions={<ActionPanel>{common}</ActionPanel>}>
        <Widget.EmptyState
          title={error ? "Sefirah not found" : "Loading…"}
          subtitle={error ? "Install Sefirah and pair your phone" : undefined}
        />
      </Widget.Stats>
    );
  }

  const { connection, connected, devices, summary } = data;
  const phone = connected ?? devices[0];
  const status = !connection.running ? "Not running" : connected ? "Connected" : "Offline";
  const statusColor = !connection.running ? Color.Red : connected ? Color.Green : Color.Orange;
  const tooltip = phone
    ? `${phone.name}${phone.lastConnected ? ` · last seen ${relativeTime(phone.lastConnected)} ago` : ""}`
    : "No paired phone";

  return (
    <Widget.Stats isLoading={isLoading} actions={<ActionPanel>{common}</ActionPanel>}>
      <Widget.EmptyState title="No paired phone" subtitle="Pair a phone in Sefirah" />
      <Widget.Stats.Item
        id="phone"
        title={phone?.name ?? "Phone"}
        value={status}
        fraction={connected ? 1 : 0}
        color={statusColor}
        isStale={!connected}
        tooltip={tooltip}
        actions={
          <ActionPanel>
            <Action
              title={connection.running ? "Open Sefirah" : "Start Sefirah"}
              icon={Icon.Mobile}
              onAction={launchSefirah}
            />
            <Action title="Show Phone Status" icon={Icon.Info} onAction={open("phone-status")} />
          </ActionPanel>
        }
      />
      <Widget.Stats.Item
        id="unread"
        title="Unread Texts"
        value={String(summary.unreadConversations)}
        color={summary.unreadConversations ? Color.Blue : undefined}
        tooltip={
          summary.latestUnread
            ? `Latest: ${summary.latestUnread.title}, ${relativeTime(summary.latestUnread.at)} ago`
            : "All caught up"
        }
        actions={
          <ActionPanel>
            <Action title="Open Messages" icon={Icon.Message} onAction={open("messages")} />
          </ActionPanel>
        }
      />
      <Widget.Stats.Item
        id="missed"
        title="Missed Calls Today"
        value={String(summary.missedCallsToday)}
        color={summary.missedCallsToday ? Color.Red : undefined}
        actions={
          <ActionPanel>
            <Action title="Open Call Log" icon={Icon.Phone} onAction={open("call-log")} />
          </ActionPanel>
        }
      />
      <Widget.Stats.Item
        id="notifications"
        title="Notifications"
        value={String(summary.notifications)}
        color={summary.notifications ? Color.Purple : undefined}
        actions={
          <ActionPanel>
            <Action title="Open Notifications" icon={Icon.Bell} onAction={open("notifications")} />
          </ActionPanel>
        }
      />
    </Widget.Stats>
  );
}
