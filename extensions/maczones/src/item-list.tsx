import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { Item, readItems, runAction } from "./maczones";

type Props = {
  file: "library.json" | "sessions.json";
  itemsKey: "layouts" | "sessions";
  kind: "layout" | "scene";
  actionTitle: string;
  icon: Icon;
  searchPlaceholder: string;
  emptyTitle: string;
  emptyDescription: string;
};

export function ItemList({
  file,
  itemsKey,
  kind,
  actionTitle,
  icon,
  searchPlaceholder,
  emptyTitle,
  emptyDescription,
}: Props) {
  const [items, setItems] = useState<Item[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    readItems(file, itemsKey)
      .then(setItems)
      .catch((reason) => setError(String(reason)));
  }, [file, itemsKey]);

  return (
    <List isLoading={!items && !error} searchBarPlaceholder={searchPlaceholder}>
      <List.EmptyView
        icon={error ? Icon.Warning : icon}
        title={error ? "Couldn't read MacZones' data" : emptyTitle}
        description={error ?? emptyDescription}
      />
      {items?.map((item) => (
        <List.Item
          key={item.id}
          icon={icon}
          title={item.name}
          actions={
            <ActionPanel>
              <Action title={actionTitle} icon={icon} onAction={() => runAction(kind, { name: item.id })} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
