import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { ActionEditor } from "./action-editor";
import { ActionLibrary, builtins, loadActions, QuickAction, saveAction, SavedAction, setHidden } from "./request";

type Changed = (library: ActionLibrary, selected?: string) => void;

export function useActionControls(library: ActionLibrary | null | undefined, onChange: Changed) {
  const { push, pop } = useNavigation();

  async function save(value: QuickAction, existingId?: string) {
    if (!library) return false;
    const saved = await saveAction(library, value, existingId);
    onChange(saved.library, saved.id);
    pop();
    return true;
  }

  function edit(initial?: SavedAction) {
    push(<ActionEditor initial={initial} submit={(value) => save(value, initial?.id)} />);
  }

  async function remove(item: SavedAction) {
    if (
      !(await confirmAlert({
        title: `Delete “${item.title}”?`,
        message: "This removes the quick action from both commands.",
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      await LocalStorage.removeItem(item.id);
      onChange(await loadActions());
    } catch {
      await showFailureToast("Reopen the menu to check your saved actions.", {
        title: "Could not delete the quick action.",
      });
    }
  }

  return { edit, remove, save };
}

export function ManageActions({
  initial,
  reminderTime,
  onChange,
}: {
  initial: ActionLibrary;
  reminderTime: string;
  onChange: Changed;
}) {
  const [library, setLibrary] = useState(initial);
  const [selected, setSelected] = useState<string>();
  const update: Changed = (items, id) => {
    setLibrary(items);
    setSelected(id);
    onChange(items, id);
  };
  const { edit, remove } = useActionControls(library, update);

  async function toggle(id: string, hidden: boolean) {
    try {
      await setHidden(id, !hidden);
      const next = await loadActions();
      setLibrary(next);
      onChange(next, hidden ? id : undefined);
    } catch {
      await showFailureToast("Reopen the menu to check which actions are visible.", {
        title: "Could not change action visibility.",
      });
    }
  }

  return (
    <List
      navigationTitle="Manage Quick Actions"
      searchBarPlaceholder="Find an action to edit, hide, or restore…"
      selectedItemId={selected}
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      {library.saved.length > 0 && (
        <List.Section title="My Actions" subtitle="Press Return to edit or ⌃ X to delete.">
          {library.saved.map((item) => (
            <List.Item
              key={item.id}
              id={item.id}
              icon={Icon.Bookmark}
              title={item.title}
              subtitle={item.instruction.split("\n", 1)[0].slice(0, 100)}
              actions={
                <ActionPanel>
                  <Action title="Edit Quick Action" icon={Icon.Pencil} onAction={() => edit(item)} />
                  <Action
                    title="Delete Quick Action"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => remove(item)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Default Actions" subtitle="Return hides or restores an action in both commands.">
        {builtins(reminderTime).map((item) => {
          const hidden = library.hidden.includes(item.id);
          return (
            <List.Item
              key={item.id}
              id={item.id}
              icon={item.icon}
              title={item.title}
              accessories={[{ text: hidden ? "Hidden" : "Visible", icon: hidden ? Icon.EyeDisabled : Icon.Eye }]}
              actions={
                <ActionPanel>
                  <Action
                    title={hidden ? "Show Quick Action" : "Hide Quick Action"}
                    icon={hidden ? Icon.Eye : Icon.EyeDisabled}
                    onAction={() => toggle(item.id, hidden)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Item
        title="New Quick Action…"
        icon={Icon.PlusCircle}
        actions={
          <ActionPanel>
            <Action title="New Quick Action" icon={Icon.PlusCircle} onAction={() => edit()} />
          </ActionPanel>
        }
      />
    </List>
  );
}
