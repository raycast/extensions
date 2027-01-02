import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useMemo, useState } from "react";
import { ConnectionItem } from "./components/ConnectionItem";
import { openApp } from "./lib/app";
import { allConnections, ConnectionsError, ENGINES, readSections, type Engine, type Section } from "./lib/connections";
import { plate } from "./lib/plate";

function load(): { sections: Section[]; error: ConnectionsError | null } {
  try {
    return { sections: readSections(), error: null };
  } catch (e) {
    return { sections: [], error: e instanceof ConnectionsError ? e : new ConnectionsError(String(e), "unreadable") };
  }
}

export default function SearchConnections() {
  const { sections, error } = useMemo(load, []);
  const [engine, setEngine] = useState<Engine | "">("");
  const engines = [...new Set(allConnections(sections).map((c) => c.engine))];

  return (
    <List
      searchBarPlaceholder="Search connections by name, address, group or engine"
      searchBarAccessory={
        engines.length > 1 ? (
          <List.Dropdown tooltip="Engine" storeValue onChange={(v) => setEngine(v as Engine | "")}>
            <List.Dropdown.Item title="All Engines" value="" icon={Icon.Coin} />
            {engines.map((e) => (
              <List.Dropdown.Item key={e} title={ENGINES[e].name} value={e} icon={plate({ engine: e, color: null })} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={error.kind === "missing" ? "No NothingTable connections here" : "Could not read the connections"}
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Open NothingTable" icon={Icon.AppWindow} onAction={openApp} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={{ source: "mark.png", tintColor: { light: "#1c2a43", dark: "#d6deed" } }}
          title={sections.length === 0 ? "No connections yet" : "No matching connections"}
          description={sections.length === 0 ? "Add one in NothingTable and it shows up here." : undefined}
          actions={
            <ActionPanel>
              <Action title="Open NothingTable" icon={Icon.AppWindow} onAction={openApp} />
            </ActionPanel>
          }
        />
      )}
      {sections.map((s) => {
        const shown = s.connections.filter((c) => !engine || c.engine === engine);
        if (shown.length === 0) return null;
        return (
          <List.Section key={s.id ?? "ungrouped"} title={s.name ?? "Connections"} subtitle={String(shown.length)}>
            {shown.map((c) => (
              <ConnectionItem key={c.id} connection={c} />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
