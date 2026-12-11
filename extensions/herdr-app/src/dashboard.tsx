import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  closeMainWindow,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { CreateForm } from "./components/create-form";
import { Message, Output } from "./components/terminal";
import { terminalRows, terminalTitle, type TerminalRow } from "./lib/model";
import { client, perform, useSnapshot } from "./lib/runtime";
import ReviveSessions from "./revive-sessions";

function statusColor(status?: string | null) {
  return status === "blocked" || status === "error"
    ? Color.Orange
    : status === "working"
      ? Color.Blue
      : status === "done"
        ? Color.Green
        : Color.SecondaryText;
}

export default function Dashboard() {
  const { data, isLoading, error, revalidate } = useSnapshot();
  const rows = data ? terminalRows(data) : [];
  const refresh = () => void revalidate();
  async function focus(row: TerminalRow) {
    if (await perform("Focusing terminal", () => client().focus(row))) await closeMainWindow();
  }
  const common = (
    <>
      <Action.Push
        title="Revive Sessions"
        icon={Icon.ArrowClockwise}
        target={<ReviveSessions navigationTitle="Revive Sessions" />}
      />
      <Action.Push
        title="Create Space"
        icon={Icon.Plus}
        target={<CreateForm navigationTitle="New Space" onCreated={refresh} />}
        shortcut={Keyboard.Shortcut.Common.New}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      <Action
        title="Open Herdr App"
        icon={Icon.AppWindow}
        onAction={() => void perform("Opening Herdr App", () => client().open())}
      />
      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </>
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search spaces, tabs and agents…"
      actions={<ActionPanel>{common}</ActionPanel>}
    >
      {!data?.spaces.length && (
        <List.EmptyView
          icon={Icon.AppWindow}
          title={error ? "Cannot reach Herdr App" : "No spaces open"}
          description={error?.message || "Create a space to get started."}
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      {!!data?.spaces.length && (
        <List.Section title="Spaces">
          {data.spaces.map((space) => (
            <List.Item
              key={space.id}
              id={space.id}
              title={space.name}
              subtitle={space.folder}
              icon={Icon.Folder}
              accessories={[{ text: space.machine || "Local" }, ...(space.active ? [{ tag: "Active" }] : [])]}
              actions={
                <ActionPanel>
                  <Action
                    title="Show Space"
                    icon={Icon.AppWindow}
                    onAction={async () => {
                      if (
                        await perform("Showing space", async () => {
                          await client().action("space.select", { id: space.id });
                          await client().open();
                        })
                      )
                        await closeMainWindow();
                    }}
                  />
                  <Action.Push
                    title="Create Tab"
                    icon={Icon.Plus}
                    target={
                      <CreateForm navigationTitle={`New Tab · ${space.name}`} space={space} onCreated={refresh} />
                    }
                  />
                  <Action.CopyToClipboard title="Copy Folder" content={space.folder} />
                  {common}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {data?.spaces.map((space) => (
        <List.Section key={space.id} title={space.name} subtitle={space.machine || "Local"}>
          {rows
            .filter((row) => row.space.id === space.id)
            .map((row) => (
              <List.Item
                key={`${row.tab.id}/${row.address}`}
                title={terminalTitle(row)}
                subtitle={`${row.tab.name} · ${row.address}`}
                keywords={[space.name, row.app || "", row.tab.name, row.address]}
                icon={{ source: row.app ? Icon.Terminal : Icon.CodeBlock, tintColor: statusColor(row.status) }}
                accessories={[{ tag: { value: row.status || "unknown", color: statusColor(row.status) } }]}
                actions={
                  <ActionPanel>
                    <Action title="Focus in Herdr App" icon={Icon.AppWindow} onAction={() => void focus(row)} />
                    {!row.space.machine && !row.address.includes("/") && (
                      <Action.Push
                        title="Revive Session"
                        icon={Icon.ArrowClockwise}
                        target={<ReviveSessions navigationTitle="Revive Sessions" initialAddress={row.address} />}
                      />
                    )}
                    <Action.Push
                      title="Read Output"
                      icon={Icon.Text}
                      target={<Output row={row} />}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action.Push
                      title="Send Message"
                      icon={Icon.Message}
                      target={<Message row={row} />}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                    />
                    <Action.Push
                      title="Create Tab"
                      icon={Icon.Plus}
                      target={
                        <CreateForm navigationTitle={`New Tab · ${space.name}`} space={space} onCreated={refresh} />
                      }
                    />
                    {row.pane && (
                      <ActionPanel.Section title="Layout">
                        <Action
                          title="Split Right"
                          icon={Icon.Plus}
                          onAction={() =>
                            void perform("Splitting pane", async () => {
                              await client().action("pane.split", { pane: row.pane, direction: "right" });
                              refresh();
                            })
                          }
                        />
                        <Action
                          title="Split Down"
                          icon={Icon.Plus}
                          onAction={() =>
                            void perform("Splitting pane", async () => {
                              await client().action("pane.split", { pane: row.pane, direction: "down" });
                              refresh();
                            })
                          }
                        />
                        <Action
                          title="Toggle Pane Zoom"
                          icon={Icon.Maximize}
                          onAction={() =>
                            void perform("Toggling zoom", () => client().action("pane.zoom", { pane: row.pane }))
                          }
                        />
                      </ActionPanel.Section>
                    )}
                    <Action.CopyToClipboard title="Copy Terminal Address" content={row.address} />
                    {common}
                  </ActionPanel>
                }
              />
            ))}
          {space.tabs
            .filter((tab) => !tab.terminals.length)
            .map((tab) => (
              <List.Item
                key={tab.id}
                title={tab.name}
                subtitle="Tab without terminals"
                icon={Icon.AppWindow}
                actions={
                  <ActionPanel>
                    <Action
                      title="Show Tab"
                      icon={Icon.AppWindow}
                      onAction={() =>
                        void perform("Showing tab", async () => {
                          await client().action("tab.select", { id: tab.id });
                          await client().open();
                        })
                      }
                    />
                    <Action.Push
                      title="Create Tab"
                      icon={Icon.Plus}
                      target={
                        <CreateForm navigationTitle={`New Tab · ${space.name}`} space={space} onCreated={refresh} />
                      }
                    />
                    {common}
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
