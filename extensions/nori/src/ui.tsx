import { useCallback, useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Icon,
  Color,
  List,
  Toast,
  showToast,
  useNavigation,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { request, Music, Song, Mode } from "./nori";

export function useRead<T>(load: () => Promise<T>, key = "", delay = 0) {
  const [state, set] = useState<{
    key: string;
    data?: T;
    error?: string;
    busy: boolean;
  }>({ key, busy: true });
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    set((s) => ({ ...s, busy: true }));
    try {
      const data = await load();
      if (id === sequence.current) set({ key, data, busy: false });
    } catch (e) {
      if (id === sequence.current)
        set({ key, error: (e as Error).message, busy: false });
    }
  }, [key]);
  useEffect(() => {
    const timer = setTimeout(refresh, delay);
    return () => {
      clearTimeout(timer);
      sequence.current++;
    };
  }, [refresh, delay]);
  return state.key === key
    ? { ...state, refresh }
    : { key, busy: true, data: undefined, error: undefined, refresh };
}

export async function perform(task: () => Promise<unknown>, message?: string) {
  try {
    await task();
    if (message)
      await showToast({ style: Toast.Style.Success, title: message });
    return true;
  } catch (e) {
    await showToast({
      style: Toast.Style.Failure,
      title: (e as Error).message,
    });
    return false;
  }
}
export const openCommand = (name: string) =>
  launchCommand({ name, type: LaunchType.UserInitiated });
export function Empty({
  error,
  title,
  refresh,
}: {
  error?: string;
  title: string;
  refresh: () => void;
}) {
  return (
    <List.EmptyView
      icon="nori.png"
      title={error ?? title}
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={refresh}
          />
        </ActionPanel>
      }
    />
  );
}
export function PlayActions({ item }: { item: Music }) {
  const play = (mode: Mode) =>
    perform(
      () => request("play", { id: item.id, mode }),
      mode === "play"
        ? undefined
        : mode === "next"
          ? "Playing next"
          : "Added to queue",
    );
  return (
    <>
      <Action title="Play" icon={Icon.Play} onAction={() => play("play")} />
      <Action
        title="Play Next"
        icon={Icon.Forward}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
        onAction={() => play("next")}
      />
      <Action
        title="Add to Queue"
        icon={Icon.List}
        shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
        onAction={() => play("enqueue")}
      />
    </>
  );
}

export function SongActions({
  song,
  refresh,
}: {
  song: Song;
  refresh: (updated: Song) => void;
}) {
  const title = song.favorite ? "Remove from Favorites" : "Add to Favorites";
  return (
    <ActionPanel.Section>
      <Action
        title={title}
        shortcut={{ modifiers: ["cmd"], key: "f" }}
        onAction={async () => {
          if (
            await perform(
              () => request("favorite", { id: song.id, on: !song.favorite }),
              song.favorite ? "Removed from favorites" : "Added to favorites",
            )
          )
            refresh({ ...song, favorite: !song.favorite });
        }}
      />
      <Action.Push
        title="Add to Playlist"
        icon={Icon.Plus}
        target={<Playlists song={song} />}
      />
    </ActionPanel.Section>
  );
}

function Playlists({ song }: { song: Song }) {
  const { data, busy, error, refresh } = useRead(() => request("playlists"));
  const { pop } = useNavigation();
  return (
    <List
      isLoading={busy}
      navigationTitle={"Add “" + song.title + "” to Playlist"}
      searchBarPlaceholder="Find a playlist"
    >
      <Empty title="No writable playlists" error={error} refresh={refresh} />
      {data?.map((p) => (
        <List.Item
          key={p.id}
          title={p.title}
          icon={Icon.List}
          actions={
            <ActionPanel>
              <Action
                title="Add to Playlist"
                onAction={async () => {
                  if (
                    await perform(
                      () => request("add", { id: song.id, playlist: p.id }),
                      "Added to " + p.title,
                    )
                  )
                    pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function musicIcon(item: Music) {
  return {
    album: Icon.Circle,
    artist: Icon.Person,
    playlist: Icon.List,
    song: Icon.Music,
  }[item.kind];
}

export function MusicRow({
  item,
  refresh,
  showPin = false,
}: {
  item: Music;
  refresh: (updated: Song) => void;
  showPin?: boolean;
}) {
  return (
    <List.Item
      title={item.title}
      icon={musicIcon(item)}
      subtitle={item.artist}
      accessories={[
        { text: item.kind === "song" && item.favorite ? "好" : undefined },
        ...(showPin && item.kind !== "song" && item.pinned
          ? [
              {
                icon: {
                  source: "thumbtack.svg",
                  tintColor: Color.SecondaryText,
                },
                tooltip: "Pinned",
              },
            ]
          : []),
      ]}
      actions={
        <ActionPanel>
          <PlayActions item={item} />
          {item.kind === "song" && (
            <SongActions song={item} refresh={refresh} />
          )}
        </ActionPanel>
      }
    />
  );
}
