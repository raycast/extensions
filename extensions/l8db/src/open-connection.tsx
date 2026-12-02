import {
  Action,
  ActionPanel,
  Color,
  closeMainWindow,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useExec, useFrecencySorting } from "@raycast/utils";
import { binary, cli, runAppAction } from "./lib/app";
import { APP_ACTIONS, errorMessage } from "./lib/binary";
import { type Connection, keywords, parseConnections } from "./lib/connections";

const ENVIRONMENT_COLORS: Record<string, Color> = {
  development: Color.Green,
  test: Color.Blue,
  staging: Color.Orange,
  production: Color.Red,
};

export default function Command() {
  const file = binary();
  const { data, error, isLoading, revalidate } = useExec(file ?? "", ["conn", "list", "-o", "json"], {
    execute: file !== null,
    keepPreviousData: true,
    parseOutput: ({ stdout }) => parseConnections(stdout),
    failureToastOptions: { title: "Could Not Load Connections" },
  });
  const { data: connections, visitItem } = useFrecencySorting(data ?? []);

  if (!file) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="l8db Not Found"
          description="Install l8db or set the binary path in the extension preferences."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  async function open(connection: Connection) {
    try {
      await cli(file as string, ["open", connection.id]);
      await visitItem(connection);
      await closeMainWindow({ clearRootSearch: true });
    } catch (error) {
      await showFailureToast(errorMessage(error), { title: "Could Not Open Connection" });
    }
  }

  async function test(connection: Connection) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Testing Connection…",
      message: connection.name,
    });
    try {
      await cli(file as string, ["conn", "test", connection.id]);
      toast.style = Toast.Style.Success;
      toast.title = "Connection Works";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Connection Failed";
      toast.message = errorMessage(error);
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search connections by name, host, or type">
      {!isLoading && error && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Connections"
          description={errorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Reload Connections" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {!isLoading && !error && (
        <List.EmptyView
          icon={Icon.HardDrive}
          title="No Connections Found"
          description="Connections are created in l8db."
          actions={
            <ActionPanel>
              <Action
                title="Manage Connections"
                icon={Icon.AppWindow}
                onAction={() => runAppAction(APP_ACTIONS.manageConnections)}
              />
            </ActionPanel>
          }
        />
      )}
      {connections.map((connection) => {
        const color = ENVIRONMENT_COLORS[connection.environment ?? ""];
        return (
          <List.Item
            key={connection.id}
            icon={{ source: Icon.HardDrive, tintColor: color }}
            title={connection.name}
            subtitle={connection.address}
            keywords={keywords(connection)}
            accessories={[
              ...connection.tags.map((tag) => ({ tag })),
              ...(connection.environment ? [{ tag: { value: connection.environment, color } }] : []),
              ...(connection.default ? [{ icon: Icon.Star, tooltip: "Default Connection" }] : []),
              ...(connection.readOnly ? [{ icon: Icon.Lock, tooltip: "Read-Only" }] : []),
              { text: connection.kind },
            ]}
            actions={
              <ActionPanel>
                <Action title="Open Connection" icon={Icon.AppWindow} onAction={() => open(connection)} />
                <Action
                  title="Test Connection"
                  icon={Icon.Plug}
                  shortcut={{
                    macOS: { modifiers: ["cmd"], key: "t" },
                    Windows: { modifiers: ["ctrl"], key: "t" },
                  }}
                  onAction={() => test(connection)}
                />
                <Action.CopyToClipboard
                  title="Copy Name"
                  content={connection.name}
                  shortcut={Keyboard.Shortcut.Common.CopyName}
                />
                <Action.CopyToClipboard
                  title="Copy Address"
                  content={connection.address}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action
                  title="Reload Connections"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
