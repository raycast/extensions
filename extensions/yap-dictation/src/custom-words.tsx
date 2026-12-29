import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useState } from "react";
import AddWordCommand from "./add-word";
import {
  activeYapFolder,
  type CustomWord,
  GetYapAction,
  GetYapPanel,
  readCustomWords,
  removeCustomWord,
  WORDS_SAVED,
} from "./yap";

export default function Command() {
  const [folder] = useState(() => activeYapFolder());
  const [state, setState] = useState(() => readCustomWords(folder));
  const { push } = useNavigation();

  function reload() {
    setState(readCustomWords(folder));
  }

  async function handleRemove(item: CustomWord) {
    if (!folder) return;
    const confirmed = await confirmAlert({
      title: `Remove "${item.word}" from Yap Words?`,
      message: `This removes the entry from the ${folder.label} word list on this Mac.`,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const result = removeCustomWord(folder, item);
    reload();
    if (result.status !== "removed") {
      await showToast({ style: Toast.Style.Failure, title: "Could not remove word", message: result.message });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: `Removed "${item.word}"`, message: WORDS_SAVED });
  }

  if (!folder) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Book}
          title="Yap is not installed on this Mac"
          description="Install Yap for Mac to teach it names, technical terms, and acronyms strictly on your device."
          actions={GetYapPanel()}
        />
      </List>
    );
  }

  const navigationTitle = `Yap Words (${folder.label})`;
  if (state.error) {
    return (
      <List navigationTitle={navigationTitle}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not read Yap Words"
          description={state.error}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={reload} />
              <GetYapAction />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const { words } = state;
  const addWord = () => push(<AddWordCommand folder={folder} onAdded={reload} />);

  return (
    <List navigationTitle={navigationTitle} searchBarPlaceholder="Filter your local Yap Words">
      <List.EmptyView
        icon={Icon.Book}
        title="No custom words yet"
        description="Add names, codebase symbols, or acronyms so Yap spells them right offline."
        actions={
          <ActionPanel>
            <Action title="Add Custom Word" icon={Icon.Plus} onAction={addWord} />
            <GetYapAction />
          </ActionPanel>
        }
      />
      {words.map((item) => (
        <List.Item
          key={item.word}
          icon={Icon.Tag}
          title={item.word}
          subtitle={item.heard.length > 0 ? `Heard as: ${item.heard.join(", ")}` : undefined}
          keywords={[item.word, ...item.heard]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard content={item.word} />
              <Action.Paste content={item.word} />
              <Action
                title="Add Custom Word"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={addWord}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={reload}
              />
              <Action
                title="Remove Word"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => handleRemove(item)}
              />
              <GetYapAction />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
