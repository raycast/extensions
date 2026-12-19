import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, List, Keyboard } from "@raycast/api";
import { usePhoneStatus } from "./lib/hooks";
import { dataDir, isDeviceConnected, launchSefirah, readUserSettings, relativeTime } from "./lib/sefirah";

export default function PhoneStatus() {
  const { data, isLoading, error, revalidate } = usePhoneStatus();
  const settings = readUserSettings();
  const dir = dataDir();

  const folders = (
    <ActionPanel.Section title="Folders">
      {settings.ReceivedFilesPath && (
        <Action.Open title="Open Received Files" icon={Icon.Download} target={settings.ReceivedFilesPath} />
      )}
      {settings.RemoteStoragePath && (
        <Action.Open title="Open Phone Storage" icon={Icon.HardDrive} target={settings.RemoteStoragePath} />
      )}
      {dir && <Action.Open title="Open Sefirah Data Folder" icon={Icon.Folder} target={dir} />}
    </ActionPanel.Section>
  );

  const base = (
    <>
      <Action title="Open Sefirah" icon={Icon.Mobile} onAction={launchSefirah} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  const go = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

  return (
    <List isLoading={isLoading}>
      {error && (
        <List.EmptyView
          icon={Icon.Mobile}
          title="Sefirah not found"
          description="Install Sefirah from the Microsoft Store, run it once and pair your phone."
          actions={<ActionPanel>{base}</ActionPanel>}
        />
      )}
      {data && (
        <>
          <List.Section title="Sefirah">
            <List.Item
              icon={{ source: Icon.CircleFilled, tintColor: data.connection.running ? Color.Green : Color.Red }}
              title={data.connection.running ? "Running" : "Not running"}
              subtitle={data.connection.serverPort ? `Listening on port ${data.connection.serverPort}` : undefined}
              actions={
                <ActionPanel>
                  {base}
                  {folders}
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="Paired Phones">
            {data.devices.map((d) => {
              const live = isDeviceConnected(d, data.connection) || data.connected?.id === d.id;
              return (
                <List.Item
                  key={d.id}
                  icon={{ source: Icon.Mobile, tintColor: live ? Color.Green : Color.SecondaryText }}
                  title={d.name}
                  subtitle={d.addresses.join(", ")}
                  accessories={[
                    live
                      ? { tag: { value: "Connected", color: Color.Green } }
                      : { tag: { value: "Offline", color: Color.Orange } },
                    ...(d.lastConnected
                      ? [{ text: `seen ${relativeTime(d.lastConnected)}`, tooltip: d.lastConnected.toLocaleString() }]
                      : []),
                  ]}
                  actions={
                    <ActionPanel>
                      {base}
                      <Action.CopyToClipboard title="Copy IP Address" content={d.addresses[0] ?? ""} />
                      <Action.CopyToClipboard title="Copy Device ID" content={d.id} />
                      {folders}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
          <List.Section title="Activity">
            <List.Item
              icon={{ source: Icon.Message, tintColor: Color.Blue }}
              title="Unread Conversations"
              accessories={[{ text: String(data.summary.unreadConversations) }]}
              actions={
                <ActionPanel>
                  <Action title="Open Messages" icon={Icon.Message} onAction={go("messages")} />
                  {base}
                </ActionPanel>
              }
            />
            <List.Item
              icon={{ source: Icon.Phone, tintColor: Color.Red }}
              title="Missed Calls Today"
              accessories={[{ text: String(data.summary.missedCallsToday) }]}
              actions={
                <ActionPanel>
                  <Action title="Open Call Log" icon={Icon.Phone} onAction={go("call-log")} />
                  {base}
                </ActionPanel>
              }
            />
            <List.Item
              icon={{ source: Icon.Bell, tintColor: Color.Purple }}
              title="Phone Notifications"
              accessories={[{ text: String(data.summary.notifications) }]}
              actions={
                <ActionPanel>
                  <Action title="Open Notifications" icon={Icon.Bell} onAction={go("notifications")} />
                  {base}
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      )}
    </List>
  );
}
