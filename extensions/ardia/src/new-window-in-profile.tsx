import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { NewWindowInContainer } from "./containers";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { call, openProfileWindow, Profile } from "./lib";

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => call<Profile[]>("profiles.list"));
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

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
              <NewWindowInContainer profile={p} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
