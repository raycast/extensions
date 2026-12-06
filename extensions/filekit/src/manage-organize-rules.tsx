import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { FolderGate } from "./components/FolderGate";
import { OrganizeView } from "./components/OrganizeView";
import { RuleForm } from "./components/RuleForm";
import { describeFilter } from "./lib/filter/filter";
import { createRuleStore, PRESET_RULES } from "./lib/organize/rules";
import type { OrganizeRule } from "./lib/organize/types";
import { getPrefs } from "./lib/prefs";
import { raycastStorage } from "./lib/storage/kv";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  const store = useMemo(() => createRuleStore(raycastStorage), []);
  const { data, isLoading, mutate, revalidate } = usePromise(() => store.read());
  const mine = data ?? [];
  const refresh = () => void revalidate();

  const item = (r: OrganizeRule) => (
    <List.Item
      key={r.id}
      title={r.name}
      subtitle={`→ ${r.destination}`}
      icon={r.builtIn ? Icon.Wand : { source: "manage-organize-rules.png" }}
      accessories={[{ text: describeFilter(r.filter) }]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Preview on Finder Folder"
            icon={{ source: "smart-organize.png" }}
            target={<FolderGate>{(folder) => <OrganizeView root={folder} prefs={prefs} />}</FolderGate>}
          />
          <Action.Push
            title={r.builtIn ? "Copy as My Rule" : "Edit Rule"}
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<RuleForm initial={r} onSaved={refresh} />}
          />
          <Action.Push
            title="New Rule"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={<RuleForm onSaved={refresh} />}
          />
          {!r.builtIn && (
            <Action
              title="Delete Rule"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={async () => {
                if (
                  await confirmAlert({
                    title: `Delete “${r.name}”?`,
                    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                  })
                ) {
                  await mutate(store.update((list) => list.filter((x) => x.id !== r.id)));
                }
              }}
            />
          )}
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle="Organize Rules"
      actions={
        <ActionPanel>
          <Action.Push title="New Rule" icon={Icon.Plus} target={<RuleForm onSaved={refresh} />} />
        </ActionPanel>
      }
    >
      <List.Section title="My Rules" subtitle={mine.length ? undefined : "Press ⌘N to create one"}>
        {mine.map(item)}
      </List.Section>
      <List.Section title="Presets">{PRESET_RULES.map(item)}</List.Section>
    </List>
  );
}
