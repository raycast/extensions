import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { type ReactNode, useState } from "react";
import { quiet } from "./ui";

// Keep Raycast's native matching while owning the query in this particular list.
export function useListFilter() {
  const [searchText, onSearchTextChange] = useState("");
  return { searchText, onSearchTextChange, filtering: true };
}

// Clearing a filter is local. Keep refresh separate so it never costs a CLI read.
export function NoMatches({
  title,
  description,
  onClear,
  children,
}: {
  title: string;
  description: string;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <List.EmptyView
      icon={quiet(Icon.MagnifyingGlass)}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={onClear} />
          {children}
        </ActionPanel>
      }
    />
  );
}
