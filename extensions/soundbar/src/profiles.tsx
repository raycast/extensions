import { Action, ActionPanel, Icon, List, open, showHUD } from "@raycast/api";
import { Unavailable } from "./lib/components";
import { useSoundBar } from "./lib/live";
import { tint } from "./lib/look";
import { showFailure, soundbar } from "./lib/soundbar";
import { Done, Profiles } from "./lib/types";

/** The profiles saved in SoundBar, each a whole mix, applied with Return. */
export default function ProfilesCommand() {
  const { data, error, hasAnswered } = useSoundBar<Profiles>(["profiles"], 30_000);

  if (error && !data) {
    return (
      <List isLoading={!hasAnswered}>
        <Unavailable error={error} />
      </List>
    );
  }

  const settings = () => open("soundbar://settings?page=profiles");
  return (
    <List isLoading={!hasAnswered} searchBarPlaceholder="Search profiles">
      {data && !data.profiles.length && (
        <List.EmptyView
          icon={Icon.Layers}
          title="No profiles yet"
          description="Set the volumes the way you like them, then save them as a profile in SoundBar → Settings → Profiles."
          actions={
            <ActionPanel>
              <Action title="Open Profiles Settings" icon={Icon.Gear} onAction={settings} />
            </ActionPanel>
          }
        />
      )}
      {(data?.profiles ?? []).map((profile) => (
        <List.Item
          key={profile.name}
          title={profile.name}
          icon={{ source: Icon.Layers, tintColor: tint() }}
          subtitle={profile.applies_when.length ? `Applies ${profile.applies_when.join(", ")}` : "Applied by hand"}
          actions={
            <ActionPanel>
              <Action
                title="Apply Profile"
                icon={Icon.Checkmark}
                onAction={async () => {
                  try {
                    const done = await soundbar<Done>(["profile", profile.name]);
                    await showHUD(done.message ?? `${profile.name} applied`);
                  } catch (caught) {
                    await showFailure(caught, `Couldn't apply ${profile.name}`);
                  }
                }}
              />
              <Action title="Open Profiles Settings" icon={Icon.Gear} onAction={settings} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
