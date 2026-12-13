import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { Entry, entries, reportError, subtitleOf, titleOf } from "./pocketry";

interface Props {
  /** The CLI arguments for a search text; empty text lists recent copies. */
  argsFor: (search: string) => string[];
  placeholder: string;
  /** When false the list ignores typing and the arguments are fixed. */
  searches?: boolean;
}

/** A list of history entries with Paste and Copy actions, shared by the commands. */
export default function EntryList({ argsFor, placeholder, searches = true }: Props) {
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDetail, setShowDetail] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    entries(argsFor(search.trim()))
      .then((found) => {
        if (!cancelled) setItems(found);
      })
      .catch((error) => {
        if (!cancelled) {
          setItems([]);
          reportError(error);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [search]);

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder={placeholder}
      onSearchTextChange={searches ? setSearch : undefined}
      filtering={!searches}
      throttle
      isShowingDetail={showDetail}
    >
      <List.EmptyView
        icon={Icon.Clipboard}
        title={loading ? "Asking Pocketry…" : "Nothing found"}
        description="Pocketry shares text entries only, never secrets, pictures or files."
      />
      {items.map((entry) => (
        <List.Item
          key={entry.index}
          icon={entry.pinned ? Icon.Pin : Icon.Clipboard}
          title={titleOf(entry)}
          subtitle={showDetail ? undefined : subtitleOf(entry)}
          accessories={showDetail ? undefined : [{ date: new Date(entry.date) }]}
          detail={<List.Item.Detail markdown={"```\n" + entry.text + "\n```"} />}
          actions={
            <ActionPanel>
              <Action.Paste title="Paste" content={entry.text} />
              <Action.CopyToClipboard title="Copy" content={entry.text} />
              <Action
                title={showDetail ? "Hide Full Text" : "Show Full Text"}
                icon={Icon.Sidebar}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
                onAction={() => setShowDetail(!showDetail)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
