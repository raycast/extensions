import {
  LocalStorage,
  Alert,
  confirmAlert,
  Form,
  useNavigation,
  List,
  ActionPanel,
  Action,
  Icon,
  Clipboard,
  showToast,
} from "@raycast/api";
import { useState } from "react";

import commandsRaw from "./commands.json";
import { Command, CommandGroup } from "./types";
import { searchKeywordInCommandGroups, formatCommandForClipboard } from "./utils";
import { useLocalStorage, usePromise, showFailureToast } from "@raycast/utils";

const storageKey = "vim-personal-commands";
type PersonalCommand = Command & { favorite?: boolean };

async function readCommands(): Promise<PersonalCommand[]> {
  const stored = await LocalStorage.getItem<string>(storageKey);
  return stored ? JSON.parse(stored) : [];
}

function CommandForm({ original, refresh }: { original?: PersonalCommand; refresh: () => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  async function save(values: Command) {
    const kbd = values.kbd.trim();
    const text = values.text.trim();
    if (!formatCommandForClipboard(kbd).trim() || !text) {
      setError("Enter a command and description");
      return;
    }
    try {
      const current = await readCommands();
      if (
        commandsRaw.some((g) => g.commands.some((c) => c.kbd === kbd)) ||
        current.some((c) => c.kbd !== original?.kbd && c.kbd === kbd)
      ) {
        setError("This command already exists");
        return;
      }
      const updated = original
        ? current.map((c) => (c.kbd === original.kbd ? { ...c, kbd, text } : c))
        : [...current, { kbd, text }];
      await LocalStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (error) {
      await showFailureToast(error, { title: "Could not save command" });
      return;
    }
    refresh();
    pop();
  }
  return (
    <Form
      navigationTitle={original ? "Edit Command" : "Add Command"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Command" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="kbd"
        title="Command"
        placeholder=":%y+"
        defaultValue={original?.kbd}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.TextField
        id="text"
        title="Description"
        placeholder="Copy the entire buffer to the clipboard"
        defaultValue={original?.text}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

export default function CommandSearch() {
  const { data: personal = [], isLoading: loadingCommands, error, revalidate } = usePromise(readCommands);
  const commandGroups: CommandGroup[] = [{ key: "My commands", commands: personal }, ...commandsRaw];

  const [searchText, setSearchText] = useState("");
  const filteredList = searchKeywordInCommandGroups(searchText, commandGroups);
  const [filter, setFilter] = useState("");
  const { isLoading, value: favorites = [], setValue: setFavorites } = useLocalStorage<string[]>("vim-favorites");

  function isStarred(command: Command) {
    return personal.find((item) => item.kbd === command.kbd)?.favorite ?? favorites.includes(command.kbd);
  }

  async function updatePersonal(command: Command, remove: boolean) {
    if (
      remove &&
      !(await confirmAlert({
        title: "Delete Command?",
        message: command.kbd,
        primaryAction: { title: "Delete Command", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    try {
      const current = await readCommands();
      const updated = remove
        ? current.filter((item) => item.kbd !== command.kbd)
        : current.map((item) => (item.kbd === command.kbd ? { ...item, favorite: !item.favorite } : item));
      await LocalStorage.setItem(storageKey, JSON.stringify(updated));
      void revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could not update command" });
    }
  }

  const addCommand = <Action.Push title="Add Command" icon={Icon.Plus} target={<CommandForm refresh={revalidate} />} />;

  return (
    <List
      isLoading={isLoading || loadingCommands}
      filtering={false}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Learn new command by searching it here."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" onChange={setFilter}>
          <List.Dropdown.Item icon={Icon.Text} title="All" value="" />
          <List.Dropdown.Item icon={Icon.Star} title="Favorites" value="Favorites" />
        </List.Dropdown>
      }
    >
      {error ? (
        <List.Item
          title="Could Not Load Personal Commands"
          subtitle={error.message}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView title="No Commands Found" actions={<ActionPanel>{addCommand}</ActionPanel>} />
      )}
      {filteredList.map((commandGroup: CommandGroup) => {
        const key = commandGroup.key;
        const commands = commandGroup.commands.filter(
          (command) => !filter || (filter === "Favorites" && isStarred(command)),
        );
        return (
          <List.Section key={key} title={key[0].toUpperCase() + key.slice(1)}>
            {commands.map((command: Command) => {
              const isFavorite = isStarred(command);
              const custom = personal.find((item) => item.kbd === command.kbd);
              return (
                <List.Item
                  key={command.kbd}
                  title={command.kbd}
                  subtitle={command.text[0].toUpperCase() + command.text.slice(1)}
                  accessories={[{ icon: isFavorite ? Icon.Star : undefined }]}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Copy Command"
                        icon={Icon.Clipboard}
                        onAction={async () => {
                          const formattedCommand = formatCommandForClipboard(command.kbd);
                          await Clipboard.copy(formattedCommand);
                          await showToast({
                            title: "Copied to Clipboard",
                            message: formattedCommand,
                          });
                        }}
                      />
                      <Action
                        icon={isFavorite ? Icon.StarDisabled : Icon.Star}
                        title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                        onAction={() =>
                          custom
                            ? updatePersonal(custom, false)
                            : setFavorites(
                                isFavorite
                                  ? favorites.filter((fav) => fav !== command.kbd)
                                  : [...favorites, command.kbd],
                              )
                        }
                      />
                      <ActionPanel.Section>
                        {addCommand}
                        {custom && (
                          <Action.Push
                            title="Edit Command"
                            icon={Icon.Pencil}
                            target={<CommandForm original={custom} refresh={revalidate} />}
                          />
                        )}
                        {custom && (
                          <Action
                            title="Delete Command"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            onAction={() => updatePersonal(custom, true)}
                          />
                        )}
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
