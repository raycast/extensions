import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { getDefaultId, setDefaultId } from "./default-playlist";
import { LoadFailed } from "./load-failed";
import { addToPlaylist, canHold, Current, currentSong, editablePlaylists, Playlist, songName } from "./sonora";
import { useLoad } from "./use-load";

type Data = { song: Current; playlists: Playlist[]; defaultId?: string };

async function load(show: (data: Data) => void) {
  const [song, defaultId] = await Promise.all([currentSong(), getDefaultId()]);
  const dataWith = (playlists: Playlist[]): Data => ({
    song,
    playlists: playlists.filter((playlist) => canHold(playlist, song)),
    defaultId,
  });
  return dataWith(await editablePlaylists((own) => show(dataWith(own))));
}

export default function AddToPlaylist() {
  const { data, error, isLoading, reload } = useLoad(load);
  const [picked, setPicked] = useState<string>();
  const defaultId = picked ?? data?.defaultId;

  async function setAsDefault(playlist: Playlist) {
    await setDefaultId(playlist.id);
    setPicked(playlist.id);
    await showToast({ style: Toast.Style.Success, title: `${playlist.name} is now your default playlist` });
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder={data ? `Add ${songName(data.song)} to…` : "Search playlists"}>
      {error ? (
        <LoadFailed error={error} onRetry={reload} />
      ) : (
        <List.EmptyView
          title={isLoading ? "Loading playlists" : "No playlists you can add to"}
          description={isLoading ? undefined : "If Sonora just opened, try again shortly"}
          icon={Icon.Music}
        />
      )}
      {data?.playlists.map((playlist) => (
        <List.Item
          key={playlist.id}
          icon={Icon.Music}
          title={playlist.name}
          accessories={playlist.id === defaultId ? [{ tag: "Default" }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Add Song"
                icon={Icon.Plus}
                onAction={() => addToPlaylist(playlist, data.song, { fromList: true })}
              />
              <Action title="Set as Default Playlist" icon={Icon.Pin} onAction={() => setAsDefault(playlist)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
