import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { hostOf } from "../lib/input";
import type { BrowserTab } from "../lib/tab";

/** Asks which tab Run on Current Tab reads, when the browser reports several active tabs or none. */
export function TabPicker({ tabs, onPick }: { tabs: BrowserTab[]; onPick: (tab: BrowserTab) => void }) {
  return (
    <List navigationTitle="Run on Which Tab?" searchBarPlaceholder="Search tabs">
      {tabs.map((t) => (
        <List.Item
          key={t.id}
          title={t.title || hostOf(t.url)}
          subtitle={hostOf(t.url)}
          keywords={[t.url]}
          actions={
            <ActionPanel>
              <Action title="Use This Tab" icon={Icon.Globe} onAction={() => onPick(t)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
