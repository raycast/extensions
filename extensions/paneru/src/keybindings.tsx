import MigrateKeybindings from "./migrate-keybindings";
import {
  Action,
  ActionPanel,
  List,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { parse } from "smol-toml";
import { discoverConfig, loadConfig } from "./lib/config-file";
import { standaloneActions } from "./lib/actions";
export default function Keybindings() {
  const [rows, setRows] =
    useState<{ binding: string; chord: string; title: string }[]>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    void (async () => {
      try {
        const s = await loadConfig(
          await discoverConfig(
            getPreferenceValues<{ configPath?: string }>().configPath,
          ),
        );
        const bindings = parse(s.text).bindings;
        setRows(
          Object.entries(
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
          }),
        );
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);
  return (
    <List
      isLoading={!rows && !error}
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
              title="Open Extension Preferences"
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
      {error && <List.Item title="Cannot Read Bindings" subtitle={error} />}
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
