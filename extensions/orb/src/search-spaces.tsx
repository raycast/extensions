import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { selectSpace } from "./orb";
import { act, spaces } from "./run";

export default function Command() {
  const { data, isLoading } = usePromise(spaces);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Spaces">
      {typeof data === "string" ? <List.EmptyView title={data} /> : null}
      {(typeof data === "string" ? [] : (data ?? [])).map((space) => (
        <List.Item
          key={space.id}
          title={space.name}
          icon={Icon.Layers}
          accessories={[
            ...(space.current ? [{ tag: "Current" }] : []),
            { text: `${space.tabs.length} ${space.tabs.length === 1 ? "tab" : "tabs"}` },
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Switch to Space"
                icon={Icon.Switch}
                onAction={() => act(selectSpace, "That Space is no longer there", space.id)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
