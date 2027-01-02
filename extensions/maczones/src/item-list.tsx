import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readItems, runAction } from "./maczones";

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
  const { data: items, error, isLoading, revalidate } = usePromise(readItems, [file, itemsKey]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder={searchPlaceholder}>
      <List.EmptyView
        icon={error ? Icon.Warning : icon}
        title={error ? "Couldn't read MacZones' data" : emptyTitle}
        description={error ? error.message : emptyDescription}
        actions={
          error && (
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          )
        }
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
