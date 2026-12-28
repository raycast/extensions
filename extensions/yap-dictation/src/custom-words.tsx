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
import { activeYapDir, GetYapAction, GetYapPanel, readCustomWords, removeCustomWord } from "./yap";

export default function Command() {
  const installed = activeYapDir() !== null;
  const [state, setState] = useState(() => (installed ? readCustomWords() : { words: [] }));
  const { push } = useNavigation();

  function reload() {
    setState(readCustomWords());
  }

  async function handleRemove(word: string) {
    const confirmed = await confirmAlert({
      title: `Remove "${word}" from Yap Words?`,
      message: "Yap will stop rewriting this custom term on this Mac.",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const result = removeCustomWord(word);
    if (result.status === "error") {
      await showToast({ style: Toast.Style.Failure, title: "Could not remove word", message: result.message });
      return;
    }
    if (result.status === "removed") {
      reload();
      await showToast({ style: Toast.Style.Success, title: `Removed "${word}"` });
    }
  }

  if (!installed) {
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

  if (state.error) {
    return (
      <List>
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

  return (
    <List searchBarPlaceholder="Filter your local Yap Words">
      <List.EmptyView
        icon={Icon.Book}
        title="No custom words yet"
        description="Add names, codebase symbols, or acronyms so Yap spells them right offline."
        actions={
          <ActionPanel>
            <Action
              title="Add Custom Word"
              icon={Icon.Plus}
              onAction={() => push(<AddWordCommand onAdded={reload} />)}
            />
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
                onAction={() => push(<AddWordCommand onAdded={reload} />)}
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
                onAction={() => handleRemove(item.word)}
              />
              <GetYapAction />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
