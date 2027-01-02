import { Action, ActionPanel, Alert, confirmAlert, Icon, List, showToast, Toast } from "@raycast/api";
import { refreshDefaultName } from "./default-playlist";
import { LoadFailed } from "./load-failed";
import { ask, performFromList, Queue, refreshSongs, Service, showError, switchService } from "./sonora";
import { useLoad } from "./use-load";

const NAMES: Record<string, string> = {
  apple: "Apple Music",
  deezer: "Deezer",
  jellyfin: "Jellyfin",
  plex: "Plex",
  soundcloud: "SoundCloud",
  spotify: "Spotify",
  subsonic: "Subsonic",
  tidal: "Tidal",
  youtube: "YouTube Music",
};

async function load() {
  const services = await ask<Service[]>("providers");
  return services.filter((service) => service.stored);
}

export default function SwitchService() {
  const { data, error, isLoading, reload } = useLoad(load);

  async function change(slug: string, name: string) {
    try {
      const { current, upcoming } = await ask<Queue>("queue");
      // Sonora keeps one queue, for the service it's on, and switching back doesn't bring it back.
      const confirmed =
        (!current && !upcoming.length) ||
        (await confirmAlert({
          title: `Switch to ${name}?`,
          message: "This stops the music and clears your queue.",
          primaryAction: { title: "Switch", style: Alert.ActionStyle.Destructive },
        }));
      if (!confirmed) return;
    } catch (error) {
      return showError(error);
    }
    await performFromList(
      async () => {
        await showToast({ style: Toast.Style.Animated, title: `Switching to ${name}` });
        try {
          await switchService(slug);
        } finally {
          // A service that can't sign in may leave Sonora on another one.
          reload();
        }
        return `Switched to ${name}`;
      },
      () => Promise.all([refreshSongs(), refreshDefaultName()]),
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search your services">
      {error ? (
        <LoadFailed error={error} onRetry={reload} />
      ) : (
        <List.EmptyView
          title={isLoading ? "Loading services" : "No services connected"}
          description={isLoading ? undefined : "Sign in to one in Sonora first"}
          icon={Icon.Music}
        />
      )}
      {data?.map(({ slug, current }) => {
        const name = NAMES[slug] ?? slug;
        return (
          <List.Item
            key={slug}
            icon={Icon.Music}
            title={name}
            accessories={current ? [{ tag: "Current" }] : []}
            actions={
              current ? undefined : (
                <ActionPanel>
                  <Action title={`Switch to ${name}`} icon={Icon.Switch} onAction={() => change(slug, name)} />
                </ActionPanel>
              )
            }
          />
        );
      })}
    </List>
  );
}
