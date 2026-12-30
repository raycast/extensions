import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ask,
  clock,
  Current,
  performFromList,
  Queue,
  QUEUE_LIMIT,
  QueueEntry,
  refreshSongs,
  send,
  SONG_COMMANDS,
  SongCommand,
  showError,
  Track,
} from "./sonora";
import { nextSong } from "./skip";

/** How often the list catches up with Sonora while it's open. */
const REFRESH = 2_000;
/** The largest album art, in points, that fits above the song's details without being cut off. */
const ART_SIZE = "180";

export default function QueueView() {
  const { queue, state, isLoading, reload } = useQueue();
  // Followed so a moved song stays selected.
  const [selected, setSelected] = useState<string>();
  const upcoming = queue?.upcoming ?? [];

  /** Changes the queue and leaves the window open. */
  async function edit(
    change: () => Promise<unknown>,
    done?: string,
    // Any change can bring another song up next.
    shownBy: readonly SongCommand[] = ["next-track"],
  ) {
    try {
      await change();
      if (done) await showToast({ style: Toast.Style.Success, title: done });
    } catch (error) {
      await showError(error);
    }
    await Promise.all([reload(), refreshSongs(shownBy)]);
  }

  function control(command: "play" | "pause" | "next") {
    if (command === "next") return edit(nextSong, undefined, SONG_COMMANDS);
    return edit(() => send(command), undefined, ["now-playing"]);
  }

  async function clear() {
    const confirmed = await confirmAlert({
      title: "Clear the queue?",
      message: "This removes every song after the current one.",
      primaryAction: { title: "Clear Queue", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await edit(() => send("queue", "clear"), "Queue cleared");
  }

  function upcomingActions({ uid, kind, track }: QueueEntry, index: number) {
    // Another device's queue can be seen but not changed.
    if (!uid) return undefined;
    // A gap is a place between songs: 0 is before the first, and the song itself still counts.
    const moveTo = (gap: number) => {
      setSelected(uid);
      return edit(() => editRow("move", uid, String(gap)));
    };
    const below = upcoming[index + 1];
    // Sonora keeps suggestions after everything else.
    const canMoveDown = below && (kind === "suggested" || below.kind !== "suggested");
    return (
      <ActionPanel>
        <Action
          title="Play Now"
          icon={Icon.Play}
          onAction={() =>
            performFromList(async () => {
              // Also for the first song: if it's no longer up next, this fails instead of playing another one.
              await editRow("move", uid, "0");
              await send("next");
              return `Playing ${track.title}`;
            }, refreshSongs)
          }
        />
        {index > 0 && <Action title="Play Next" icon={Icon.Forward} onAction={() => moveTo(0)} />}
        {index > 0 && (
          <Action
            title="Move up"
            icon={Icon.ArrowUp}
            shortcut={Keyboard.Shortcut.Common.MoveUp}
            onAction={() => moveTo(index - 1)}
          />
        )}
        {canMoveDown && (
          <Action
            title="Move Down"
            icon={Icon.ArrowDown}
            shortcut={Keyboard.Shortcut.Common.MoveDown}
            onAction={() => moveTo(index + 2)}
          />
        )}
        <Action
          title="Remove from Queue"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => edit(() => editRow("remove", uid), `Removed ${track.title}`)}
        />
        {upcoming.some((each) => each.kind !== "suggested") && (
          <Action
            title="Clear Queue"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.RemoveAll}
            onAction={clear}
          />
        )}
      </ActionPanel>
    );
  }

  const playing = state === "playing" || state === "loading";
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(queue?.current || upcoming.length)}
      searchBarPlaceholder="Search the queue"
      selectedItemId={selected}
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      <List.EmptyView icon={Icon.Music} title={isLoading ? "Loading the queue" : "Nothing in the queue"} />
      {queue?.current && (
        <List.Section title={playing ? "Now Playing" : "Paused"}>
          <Song
            id="current"
            track={queue.current.track}
            actions={
              <ActionPanel>
                <Action
                  title={playing ? "Pause" : "Play"}
                  icon={playing ? Icon.Pause : Icon.Play}
                  onAction={() => control(playing ? "pause" : "play")}
                />
                <Action title="Next Song" icon={Icon.Forward} onAction={() => control("next")} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section
        title="Up Next"
        subtitle={upcoming.length < QUEUE_LIMIT ? `${upcoming.length}` : `First ${QUEUE_LIMIT}`}
      >
        {upcoming.map((entry, index) => (
          <Song
            key={entry.uid ?? index}
            id={entry.uid ?? `${index}`}
            track={entry.track}
            kind={entry.kind}
            actions={upcomingActions(entry, index)}
          />
        ))}
      </List.Section>
    </List>
  );
}

/** Changes an upcoming song, which may have played or been removed since the list last caught up. */
async function editRow(...args: ["move", uid: string, gap: string] | ["remove", uid: string]) {
  try {
    await send("queue", ...args);
  } catch (error) {
    const gone = error instanceof Error && error.message.startsWith("No upcoming queue row");
    throw gone ? new Error("That song is no longer in the queue") : error;
  }
}

/** Icons, since the list is too narrow for words next to a song's name. */
const MARKS = {
  context: [],
  queued: [{ icon: Icon.PlusCircle, tooltip: "Queued" }],
  suggested: [{ icon: Icon.Stars, tooltip: "Suggested" }],
};

type SongProps = { id: string; track: Track; kind?: QueueEntry["kind"]; actions?: React.ReactNode };

function Song({ id, track, kind = "context", actions }: SongProps) {
  const { Label } = List.Item.Detail.Metadata;
  return (
    <List.Item
      id={id}
      icon={track.cover ? { source: track.cover, fallback: Icon.Music } : Icon.Music}
      title={track.title}
      subtitle={track.artists.join(", ")}
      keywords={[...track.artists, track.album]}
      accessories={MARKS[kind]}
      detail={
        <List.Item.Detail
          markdown={track.cover ? `![Album art](${artwork(track.cover)})` : undefined}
          metadata={
            <List.Item.Detail.Metadata>
              <Label title="Song" text={track.title} />
              {track.artists.length > 0 && <Label title="Artist" text={track.artists.join(", ")} />}
              {track.album && <Label title="Album" text={track.album} />}
              <Label title="Length" text={clock(track.duration)} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={actions}
    />
  );
}

/** The cover's address, with the size Raycast should draw it at. */
function artwork(cover: string) {
  try {
    const url = new URL(cover);
    url.searchParams.set("raycast-width", ART_SIZE);
    url.searchParams.set("raycast-height", ART_SIZE);
    return url.href.replace(/[()]/g, (bracket) => (bracket === "(" ? "%28" : "%29"));
  } catch {
    return cover;
  }
}

function useQueue() {
  const [data, setData] = useState<{ queue: Queue; state?: Current["state"] }>();
  const [isLoading, setIsLoading] = useState(true);
  const latest = useRef(0);
  const failed = useRef(false);
  const waiting = useRef(false);
  const shown = useRef<string | undefined>(undefined);

  const reload = useCallback(async () => {
    // An answer asked for before an edit would undo it on screen, so only the latest one counts.
    const turn = ++latest.current;
    waiting.current = true;
    try {
      const [queue, current] = await Promise.all([ask<Queue>("queue"), ask<Current | null>("current")]);
      if (turn !== latest.current) return;
      failed.current = false;
      const next = { queue, state: current?.state };
      // Most of the time nothing changed. Comparing takes far less than drawing every song again.
      const text = JSON.stringify(next);
      if (text !== shown.current) setData(next);
      shown.current = text;
    } catch (error) {
      if (turn !== latest.current) return;
      setData(undefined);
      shown.current = undefined;
      // Once is enough while Sonora stays closed.
      if (!failed.current) await showError(error);
      failed.current = true;
    } finally {
      if (turn === latest.current) {
        waiting.current = false;
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    reload();
    const timer = setInterval(() => {
      if (!waiting.current) reload();
    }, REFRESH);
    return () => {
      clearInterval(timer);
      latest.current++;
    };
  }, [reload]);

  return { ...data, isLoading, reload };
}
