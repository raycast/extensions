import { Action, ActionPanel, Icon, List, type LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Failed } from "./failed";
import { webAddress } from "./address";
import { openAddress } from "./orb";
import { act, spaces } from "./run";

export default function Command(props: LaunchProps<{ arguments: Arguments.OpenInSpace }>) {
  const { data, error, isLoading, revalidate } = usePromise(spaces);
  const url = webAddress(props.fallbackText ?? props.arguments.url);
  const open = (space: string, how: string) => act(openAddress, "That Space is no longer there", url ?? "", space, how);
  return (
    <List isLoading={isLoading} searchBarPlaceholder={url ? `Open ${url} in…` : "Give an http or https address"}>
      {error ? <Failed title="Could not reach Orb" description={error.message} retry={revalidate} /> : null}
      {typeof data === "string" ? <Failed title={data} retry={revalidate} /> : null}
      {!url ? <List.EmptyView title="Give an http or https address" /> : null}
      {(typeof data === "string" || !url ? [] : (data ?? [])).map((space) => (
        <List.Item
          key={space.id}
          title={space.name}
          icon={Icon.Layers}
          accessories={space.current ? [{ tag: "Current" }] : []}
          actions={
            <ActionPanel>
              <Action title="Open in Space" icon={Icon.Globe} onAction={() => open(space.id, "front")} />
              <Action title="Open in Background" icon={Icon.Layers} onAction={() => open(space.id, "background")} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
