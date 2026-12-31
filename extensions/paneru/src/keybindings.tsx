import MigrateKeybindings from "./migrate-keybindings";
import {
  Action,
  ActionPanel,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { parse } from "smol-toml";
import { discoverConfig, loadConfig } from "./lib/config-file";
import { standaloneActions } from "./lib/actions";

async function loadBindings() {
  const { configPath } = getPreferenceValues<Preferences>();
  const snapshot = await loadConfig(await discoverConfig(configPath));
  const bindings = parse(snapshot.text).bindings;
  return Object.entries(
    bindings && typeof bindings === "object" ? bindings : {},
  ).flatMap(([binding, value]) => {
    const match = standaloneActions.find(
      (a) => a.binding === binding || a.args.join(" ") === binding,
    );
    return (Array.isArray(value) ? value : [value]).map((chord) => ({
      binding,
      chord: String(chord),
      title:
        match?.title ??
        "No exact standalone command; use the targeted control if applicable",
    }));
  });
}

export default function Keybindings() {
  const {
    data: rows,
    error,
    isLoading,
    revalidate,
  } = usePromise(loadBindings, [], {
    onError: async (error) => {
      await showFailureToast(error, { title: "Cannot Read Bindings" });
    },
  });
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search existing Paneru key assignments…"
    >
      <List.Item
        title="Assign Hotkeys in Raycast Settings"
        subtitle="Use AI-assisted migration or assign hotkeys manually"
        actions={
          <ActionPanel>
            <Action.Push
              title="Migrate with Raycast AI"
              target={<MigrateKeybindings />}
            />
            <Action
              title="Reload Keybindings"
              onAction={() => void revalidate()}
            />
            <Action
              title="Open Extension Preferences"
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
      {error && (
        <List.Item title="Cannot Read Bindings" subtitle={error.message} />
      )}
      {rows?.map((row, i) => (
        <List.Item
          key={i}
          title={row.title}
          subtitle={row.binding}
          accessories={[{ text: row.chord }]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Assignment Reference"
                content={`${row.title}: ${row.chord} (${row.binding})`}
              />
              <Action
                title="Open Extension Preferences"
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ))}
      {rows?.length === 0 && <List.Item title="No TOML Keybindings Found" />}
    </List>
  );
}
