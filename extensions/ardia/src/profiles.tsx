import { Action, ActionPanel, Alert, Color, Icon, List, confirmAlert } from "@raycast/api";
import { NewWindowInContainer } from "./containers";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { act, call, Profile } from "./lib";

type Win = { id: string; focused?: boolean; kind?: string };

export default function Command() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => call<Profile[]>("profiles.list"));
  const focusedWindow = async () => {
    const w = await call<Win[] | { windows: Win[] }>("windows");
    const list = Array.isArray(w) ? w : w.windows;
    const f = list.find((x) => x.focused) ?? list[0];
    if (!f) throw new Error("No Ardia window open");
    return f.id;
  };
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search profiles">
      {(data ?? []).map((p) => (
        <List.Item
          key={p.id}
          icon={Icon.Person}
          title={p.name}
          subtitle={p.id}
          accessories={p.default ? [{ tag: { value: "default", color: Color.Blue } }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Switch Focused Window to Profile"
                icon={Icon.ArrowRight}
                onAction={() =>
                  act("Switch profile", async () =>
                    call("windows.switchProfile", { window: await focusedWindow(), profile: p.id }),
                  )
                }
              />
              <Action
                title="New Window in Profile"
                icon={Icon.Window}
                onAction={() => act("New window", () => call("windows.create", { profile: p.id }))}
              />
              <NewWindowInContainer profile={p} />
              <Action
                title="Set as Default"
                icon={Icon.Star}
                onAction={() => act("Set default", () => call("profiles.setDefault", { profile: p.id }), revalidate)}
              />
              <Action.CopyToClipboard title="Copy Profile ID" content={p.id} />
              <Action
                title="Delete Profile"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: `Delete profile “${p.name}”?`,
                      message: "Deletes the profile and its data.",
                      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    act("Delete profile", () => call("profiles.delete", { profile: p.id }), revalidate);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
