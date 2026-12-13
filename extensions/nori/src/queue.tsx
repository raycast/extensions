import { useEffect, useRef } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  confirmAlert,
  Alert,
  Keyboard,
} from "@raycast/api";
import { request, watch, Edit } from "./nori";
import { Empty, SongActions, perform, useRead } from "./ui";

export default function Queue() {
  const page = useRef<number | undefined>(undefined);
  const { data, busy, error, refresh } = useRead(() =>
    request("queue", { start: page.current }),
  );
  // A jump is acknowledged before the engine reports the newly heard entry.
  // Hold the visible page while the playback event moves the icon.
  useEffect(() => {
    if (data)
      page.current = data.start ?? (data.next ?? data.total) - data.rows.length;
  }, [data]);
  useEffect(() => {
    if (!error) return watch("player", refresh);
  }, [error, refresh]);
  const hasCurrent = data?.rows.some((row) => row.current);
  function showPage(offset?: number) {
    page.current = offset;
    return refresh();
  }
  return (
    <List
      isLoading={busy}
      searchBarPlaceholder="Find a song in the queue"
      navigationTitle={data ? "Queue · " + data.total : "Queue"}
    >
      <Empty title="Nothing queued" error={error} refresh={refresh} />
      {data?.rows.map(({ song, index, current: playing }, i) => {
        const edit = async (action: Edit) => {
          if (
            action === "remove" &&
            !(await confirmAlert({
              title: "Remove “" + song.title + "” from the queue?",
              primaryAction: {
                title: "Remove",
                style: Alert.ActionStyle.Destructive,
              },
            }))
          )
            return;
          await perform(() =>
            request("edit", { revision: data.revision, index, action }),
          );
          await refresh();
        };
        return (
          <List.Item
            key={index}
            id={String(index)}
            title={song.title}
            subtitle={song.artist}
            icon={
              playing
                ? { source: Icon.Play, tintColor: Color.PrimaryText }
                : Icon.Music
            }
            accessories={[{ text: song.favorite ? "好" : undefined }]}
            actions={
              <ActionPanel>
                <Action
                  title={playing ? "Play or Pause" : "Play from Here"}
                  icon={Icon.Play}
                  onAction={async () => {
                    if (playing)
                      await perform(() =>
                        request("control", { action: "toggle" }),
                      );
                    else await edit("jump");
                  }}
                />
                {data.reorder && i > 0 && (
                  <Action
                    title="Move up"
                    icon={Icon.ArrowUp}
                    shortcut={Keyboard.Shortcut.Common.MoveUp}
                    onAction={() => edit("up")}
                  />
                )}
                {data.reorder && i < data.rows.length - 1 && (
                  <Action
                    title="Move Down"
                    icon={Icon.ArrowDown}
                    shortcut={Keyboard.Shortcut.Common.MoveDown}
                    onAction={() => edit("down")}
                  />
                )}
                <Action
                  title="Remove from Queue"
                  style={Action.Style.Destructive}
                  icon={Icon.Trash}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => edit("remove")}
                />
                <ActionPanel.Section>
                  {data.previous !== null && (
                    <Action
                      title="Show Earlier Songs"
                      icon={Icon.ArrowLeft}
                      onAction={() => showPage(data.previous ?? undefined)}
                    />
                  )}
                  {data.next !== null && (
                    <Action
                      title="Show Later Songs"
                      icon={Icon.ArrowRight}
                      onAction={() => showPage(data.next ?? undefined)}
                    />
                  )}
                  {!hasCurrent && (
                    <Action
                      title="Return to Now Playing"
                      icon={Icon.Play}
                      onAction={() => showPage(undefined)}
                    />
                  )}
                </ActionPanel.Section>
                <SongActions song={song} refresh={refresh} />
                <Action
                  title="Refresh Queue"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
