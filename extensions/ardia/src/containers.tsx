import { Action, ActionPanel, Color, Icon, List, showHUD } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { ErrorView } from "./error-view";
import { call, Profile } from "./lib";

type Container = { id: string; name: string; color: string };

const COLORS: Record<string, Color> = {
  blue: Color.Blue,
  green: Color.Green,
  orange: Color.Orange,
  pink: Color.Magenta,
  purple: Color.Purple,
  red: Color.Red,
  yellow: Color.Yellow,
};

async function openContainerWindow(profile: Profile, container: Container) {
  try {
    await call("windows.create", { profile: profile.id, container: container.id });
    await showHUD(`New window in ${profile.name} · ${container.name}`);
  } catch (e) {
    await showFailureToast(e, { title: "Could not open window" });
  }
}

/** A profile's containers (separate sign-ins); picking one opens a new window in it. */
function ContainerList({ profile }: { profile: Profile }) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (id: string) => (await call<{ containers: Container[] }>("profiles.containers", { profile: id })).containers,
    [profile.id],
  );
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Containers in ${profile.name}`}
      searchBarPlaceholder="Open a new window in container"
    >
      <List.EmptyView
        icon={Icon.Box}
        title="No Containers"
        description="Add them in Ardia under Settings › Profiles › Containers."
      />
      {(data ?? []).map((c) => (
        <List.Item
          key={c.id}
          icon={{ source: Icon.CircleFilled, tintColor: COLORS[c.color] ?? Color.SecondaryText }}
          title={c.name}
          actions={
            <ActionPanel>
              <Action
                title="New Window in Container"
                icon={Icon.Window}
                onAction={() => openContainerWindow(profile, c)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function NewWindowInContainer({ profile }: { profile: Profile }) {
  return (
    <Action.Push
      title="New Window in Container…"
      icon={Icon.Box}
      shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      target={<ContainerList profile={profile} />}
    />
  );
}
