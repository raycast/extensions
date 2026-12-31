import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Failed } from "./failed";
import { selectSpace } from "./orb";
import { act, spaces } from "./run";

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(spaces);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Spaces">
      {error ? <Failed title="Could not reach Orb" description={error.message} retry={revalidate} /> : null}
      {typeof data === "string" ? <Failed title={data} retry={revalidate} /> : null}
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
