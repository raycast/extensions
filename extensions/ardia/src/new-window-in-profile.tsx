import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { call, openProfileWindow, Profile } from "./lib";

export default function Command() {
  const { data, isLoading } = useCachedPromise(() => call<Profile[]>("profiles.list"));
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Open a new window in profile">
      {(data ?? []).map((p) => (
        <List.Item
          key={p.id}
          icon={Icon.Person}
          title={p.name}
          accessories={p.default ? [{ tag: { value: "default", color: Color.Blue } }] : []}
          actions={
            <ActionPanel>
              <Action title="New Window" icon={Icon.Window} onAction={() => openProfileWindow(p.id)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
