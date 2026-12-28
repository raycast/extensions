import { Action, ActionPanel, Icon, Widget, open } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { tint } from "../lib/look";
import { Profiles } from "../lib/types";
import { RetryAction, actor, emptyFor, show } from "../lib/widget";

/** Your SoundBar profiles, each a whole mix applied with a click. */
export default function ProfilesWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Profiles>(["profiles"], 30_000);
  const act = actor(revalidate);
  const empty = (!data && emptyFor(error)) || {
    title: "No profiles yet",
    subtitle: "Save one in SoundBar → Settings → Profiles",
  };
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Show Profiles" icon={Icon.Layers} onAction={show("profiles")} />
          <Action
            title="Open Profiles Settings"
            icon={Icon.Gear}
            onAction={() => open("soundbar://settings?page=profiles")}
          />
          <RetryAction onRetry={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {(data?.profiles ?? []).slice(0, 12).map((profile) => (
        <Widget.List.Item
          key={profile.name}
          id={profile.name}
          title={profile.name}
          icon={{
            value: { source: Icon.Layers, tintColor: tint() },
            tooltip: profile.applies_when.length ? `Applies ${profile.applies_when.join(", ")}` : "Applied by hand",
          }}
          actions={
            <ActionPanel>
              <Action
                title={`Apply ${profile.name}`}
                icon={Icon.Checkmark}
                onAction={() => act(["profile", profile.name])}
              />
              <Action title="Show Profiles" icon={Icon.Layers} onAction={show("profiles")} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
