import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { LoadFailed } from "./load-failed";
import { ask, listPlaylists, openInSonora, performFromList, Playlist, refreshSongs, send } from "./sonora";
import { useLoad } from "./use-load";

async function load() {
  const [playlists, provider] = await Promise.all([listPlaylists(), ask<string | null>("provider")]);
  return { playlists, provider };
}

/** The addresses each service gives its playlists. The other services Sonora knows have none it reads. */
const LINKS: Record<string, (id: string) => string> = {
  apple: (id) => `https://music.apple.com/library/playlist/${id}`,
  deezer: (id) => `https://www.deezer.com/playlist/${id}`,
  soundcloud: (id) => `https://api.soundcloud.com/playlists/${id}`,
  spotify: (id) => `https://open.spotify.com/playlist/${id}`,
  tidal: (id) => `https://tidal.com/playlist/${id}`,
  youtube: (id) => `https://music.youtube.com/playlist?list=${id}`,
};

/** Sonora plays and opens playlists by link, not id. */
function linkTo(playlist: Playlist, provider: string | null) {
  const link = LINKS[provider ?? ""];
  // Ids with a colon are lists the service made, such as mixes, or files on this computer.
  if (!link || playlist.id.includes(":")) throw new Error(`Sonora can't open ${playlist.name} from here`);
  return link(encodeURIComponent(playlist.id));
}

export default function OpenPlaylist() {
  const { data, error, isLoading, reload } = useLoad(load);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search playlists">
      {error ? (
        <LoadFailed error={error} onRetry={reload} />
      ) : (
        <List.EmptyView
          title={isLoading ? "Loading playlists" : "No playlists found"}
          description={isLoading ? undefined : "If Sonora just opened, try again shortly"}
          icon={Icon.Music}
        />
      )}
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          actions={
            <ActionPanel>
              <Action
                title="Play"
                icon={Icon.Play}
                onAction={() =>
                  performFromList(async () => {
                    await send("play", linkTo(playlist, data.provider));
                    return `Playing ${playlist.name}`;
                  }, refreshSongs)
                }
              />
              <Action
                title="Open in Sonora"
                icon={Icon.AppWindow}
                onAction={() =>
                  performFromList(async () => {
                    await openInSonora(linkTo(playlist, data.provider));
                    return `Opened ${playlist.name}`;
                  })
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
