import path from "node:path";
import { Action, ActionPanel, Color, Icon, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { shortPath } from "../lib/commands.ts";
import { useFolderMatches } from "../use-folder-matches.ts";

/** Enter goes into a folder. The first row, or ⌘↵ on any row, uses it. */
export function FolderPicker({ start, onPick }: { start: string; onPick: (folder: string) => void }) {
  const { pop } = useNavigation();
  const [open, setOpen] = useState(start);
  const [query, setQuery] = useState("");
  const { folder, filter, matches, error, isLoading } = useFolderMatches(query, open);

  const goTo = (next: string) => {
    setOpen(next);
    setQuery("");
  };
  const pick = (next: string) => {
    pop();
    onPick(next);
  };
  const useAction = (target: string) => (
    <Action title="Use This Folder" icon={Icon.CheckCircle} onAction={() => pick(target)} />
  );
  const goUpAction = (
    <Action
      title="Go to Parent Folder"
      icon={Icon.ArrowUp}
      shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
      onAction={() => goTo(path.dirname(folder))}
    />
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle="Choose Folder"
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Filter folders, or type a path such as ~/Documents/"
    >
      {!filter && !error && (
        <List.Item
          key={`use ${folder}`}
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title={`Use ${shortPath(folder)}`}
          actions={
            <ActionPanel>
              {useAction(folder)}
              {goUpAction}
            </ActionPanel>
          }
        />
      )}
      <List.Section title={shortPath(folder)}>
        {matches.map((target) => (
          <List.Item
            key={target}
            icon={Icon.Folder}
            title={path.basename(target)}
            actions={
              <ActionPanel>
                <Action title="Open Folder" icon={Icon.ArrowRight} onAction={() => goTo(target)} />
                {useAction(target)}
                {goUpAction}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {!isLoading && (
        <List.EmptyView
          icon={Icon.Folder}
          title={error ? "This Folder Cannot Be Opened" : "No Matching Folders"}
          description={shortPath(folder)}
          actions={<ActionPanel>{goUpAction}</ActionPanel>}
        />
      )}
    </List>
  );
}
