import { Action, ActionPanel, Icon, List, openExtensionPreferences, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { Entry, entries, literalMarkdown, sharedCharacterLimit, subtitleOf, titleOf } from "./pocketry";

interface Props {
  /** The CLI arguments for a search text; empty text lists recent copies. */
  argsFor: (search: string) => string[];
  placeholder: string;
  /** When false the list ignores typing and the arguments are fixed. */
  searches?: boolean;
}

const shortenedNote = `Pocketry shares the first ${sharedCharacterLimit.toLocaleString("en-US")} characters of this entry.`;

/** A list of history entries with Paste and Copy actions, shared by the commands. */
export default function EntryList({ argsFor, placeholder, searches = true }: Props) {
  const [search, setSearch] = useState("");
  const [showDetail, setShowDetail] = useState(false);
  const { data, isLoading, error, revalidate } = usePromise((text: string) => entries(argsFor(text.trim())), [search], {
    failureToastOptions: { title: "Pocketry" },
  });
  const items = error ? [] : (data ?? []);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={placeholder}
      onSearchTextChange={searches ? setSearch : undefined}
      filtering={!searches}
      throttle
      isShowingDetail={showDetail && items.length > 0}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Pocketry didn't answer"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Clipboard}
          title={isLoading ? "Asking Pocketry…" : "Nothing found"}
          description="Pocketry shares text entries only, never secrets, pictures or files."
        />
      )}
      {items.map((entry) => (
        <EntryItem
          key={entry.index}
          entry={entry}
          showDetail={showDetail}
          toggleDetail={() => setShowDetail(!showDetail)}
        />
      ))}
    </List>
  );
}

function EntryItem({
  entry,
  showDetail,
  toggleDetail,
}: {
  entry: Entry;
  showDetail: boolean;
  toggleDetail: () => void;
}) {
  const shortened = entry.truncated === true;
  const accessories: List.Item.Accessory[] = [];
  if (shortened) accessories.push({ tag: "Shortened", tooltip: shortenedNote });
  if (!showDetail) accessories.push({ date: new Date(entry.date) });
  const markdown = literalMarkdown(entry.text) + (shortened ? `\n\n*${shortenedNote}*` : "");

  return (
    <List.Item
      icon={entry.pinned ? Icon.Pin : Icon.Clipboard}
      title={titleOf(entry)}
      subtitle={showDetail ? undefined : subtitleOf(entry)}
      accessories={accessories}
      detail={<List.Item.Detail markdown={markdown} />}
      actions={
        <ActionPanel>
          <Action.Paste
            title={shortened ? "Paste Shortened Text" : "Paste"}
            content={entry.text}
            onPaste={shortened ? () => showHUD(shortenedNote) : undefined}
          />
          <Action.CopyToClipboard
            title={shortened ? "Copy Shortened Text" : "Copy"}
            content={entry.text}
            onCopy={shortened ? () => showHUD(shortenedNote) : undefined}
          />
          <Action
            title={showDetail ? "Hide Full Text" : "Show Full Text"}
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={toggleDetail}
          />
        </ActionPanel>
      }
    />
  );
}
