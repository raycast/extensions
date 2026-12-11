import { useEffect, useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { View } from "./components/View";
import TrackListItem from "./components/TrackListItem";
import EpisodeListItem from "./components/EpisodeListItem";
import { QueuePosition } from "./components/PlayFromQueueAction";
import { NowPlayingState } from "./components/nowPlayingAccessory";
import { useQueue } from "./hooks/useQueue";
import { usePlayerState } from "./hooks/usePlayerState";
import { QueueItem } from "./api/getQueue";
import { PlayerState } from "./api/playerState";
import { getErrorMessage } from "./helpers/getError";
import { queueEntryOf, QueueNumbering, queueRowId, renumberQueue } from "./helpers/queueEntries";
import { commitQueueOrder, moveItem } from "./api/queueOrder";
import { isJumping } from "./api/skipToQueueItem";

// How far back the playing song's progress has to go between two checks to count as starting over.
const RESTART_MS = 3000;

type QueueMove = { index: number; count: number; onMove: (from: number, to: number) => void };

// Play skips forward to an upcoming item instead of replacing the queue with it. Upcoming items can also be moved.
function QueueListItem({
  id,
  item,
  queuePosition,
  queueMove,
  nowPlaying,
}: {
  id: string;
  item: QueueItem;
  queuePosition: QueuePosition;
  queueMove?: QueueMove;
  nowPlaying?: NowPlayingState;
}) {
  return item.type == "episode" ? (
    <EpisodeListItem
      id={id}
      episode={item}
      queuePosition={queuePosition}
      queueMove={queueMove}
      nowPlaying={nowPlaying}
    />
  ) : (
    <TrackListItem
      id={id}
      track={item}
      album={item.album}
      queuePosition={queuePosition}
      queueMove={queueMove}
      nowPlaying={nowPlaying}
    />
  );
}

function Queue() {
  const { queueData, queueError, queueIsLoading, queueRevalidate } = useQueue();
  const { playerState, playerRevalidate, setPaused } = usePlayerState();

  // After a jump, a move or a pause, reload both the queue and the playback state.
  const reload = () => {
    queueRevalidate();
    playerRevalidate();
  };

  // The playback state refreshes on its own. The queue moved on, so reload it, each time the state shows a different
  // song than the list, including nothing when the list shows a song or the other way around, and when the same song
  // starts over, as when the next copy of a song queued twice in a row begins. A reload that came back out of date is
  // retried at the next refresh. Only one reload runs at a time, and a failed lookup changes nothing.
  const latestQueue = useRef({ queueData, queueIsLoading, queueRevalidate });
  latestQueue.current = { queueData, queueIsLoading, queueRevalidate };
  const comparedState = useRef<PlayerState | undefined>(undefined);
  useEffect(() => {
    const { queueData, queueIsLoading, queueRevalidate } = latestQueue.current;
    // Keep the state last compared while a reload runs, so a restart seen meanwhile is still caught next time.
    if (!playerState || queueIsLoading) return;
    const previous = comparedState.current;
    comparedState.current = playerState;
    const restarted =
      previous?.uri !== undefined &&
      previous.uri === playerState.uri &&
      (playerState.progressMs ?? 0) + RESTART_MS < (previous.progressMs ?? 0);
    if (restarted || playerState.uri !== queueData?.current?.uri) queueRevalidate();
  }, [playerState]);

  // Number the rows so each keeps its ID as the queue moves up. Renumbering the same list again keeps the numbers.
  const previousNumbering = useRef<QueueNumbering | undefined>(undefined);
  const numbering = useMemo(() => {
    const uris = [queueData?.current?.uri ?? null, ...(queueData?.queue ?? []).map((item) => item.uri ?? null)];
    previousNumbering.current = renumberQueue(previousNumbering.current, uris);
    return previousNumbering.current;
  }, [queueData]);

  // The cursor stays on the entry it's on as the queue moves, including the song just jumped to, which moves up to
  // Now Playing. When that entry has left the list, the cursor goes to Now Playing. Holds the selected entry, not its
  // row ID, since the row ID changes when the entry moves.
  const [selection, setSelection] = useState<string>();

  const current = queueData?.current;
  const upcoming = queueData?.queue ?? [];

  // A move rewrites the queue, so only one runs at a time and none runs while a jump counts its skips.
  const moving = useRef(false);
  async function onMove(from: number, to: number) {
    if (moving.current || from === to) return;
    if (isJumping()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Still skipping ahead…",
        message: "Try again once the jump finishes.",
      });
      return;
    }
    moving.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating queue" });
    try {
      const result = await commitQueueOrder(upcoming, moveItem(upcoming, from, to));
      if (!result) {
        toast.style = Toast.Style.Failure;
        toast.title = "Queue changed";
        toast.message = "Refresh and try again.";
      } else if (result.pauseFailed) {
        toast.style = Toast.Style.Failure;
        toast.title = "Queue updated";
        toast.message = "Spotify kept playing.";
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Queue updated";
      }
      reload();
    } catch (error) {
      reload();
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't reorder queue";
      toast.message = getErrorMessage(error);
    } finally {
      moving.current = false;
    }
  }

  if (queueError) {
    return (
      <List isLoading={queueIsLoading}>
        <List.EmptyView
          title="Unable to load queue"
          description={getErrorMessage(queueError)}
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Repeat}
                title="Refresh"
                onAction={async () => queueRevalidate()}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (!current && upcoming.length == 0) {
    return (
      <List isLoading={queueIsLoading}>
        <List.EmptyView
          title="Queue"
          description="Your queue is empty."
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Repeat}
                title="Refresh"
                onAction={async () => queueRevalidate()}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const nowPlayingId = queueRowId(numbering, 0);
  const upcomingIds = upcoming.map((_, i) => queueRowId(numbering, i + 1));
  const listedIds = current ? [nowPlayingId, ...upcomingIds] : upcomingIds;
  const selectedItemId = listedIds.find((id) => queueEntryOf(id) === selection) ?? listedIds[0];

  return (
    <List
      isLoading={queueIsLoading}
      selectedItemId={selectedItemId}
      // Raycast can report no selection while the items change. Keep the last one, so the cursor isn't reset.
      onSelectionChange={(id) => id && setSelection(queueEntryOf(id))}
    >
      {current && (
        <List.Section title="Now Playing">
          <QueueListItem
            id={nowPlayingId}
            item={current}
            queuePosition={{
              index: "playing",
              onPlay: reload,
              isPaused: playerState?.isPaused,
              setPaused,
            }}
            nowPlaying={playerState?.isPaused ? "paused" : "playing"}
          />
        </List.Section>
      )}
      <List.Section title="Next Up">
        {upcoming.map((item, i) => (
          <QueueListItem
            id={upcomingIds[i]}
            item={item}
            key={queueEntryOf(upcomingIds[i])}
            queuePosition={{ index: i, onPlay: reload, listed: numbering.uris }}
            queueMove={{ index: i, count: upcoming.length, onMove }}
          />
        ))}
      </List.Section>
    </List>
  );
}

export default function Command() {
  return (
    <View>
      <Queue />
    </View>
  );
}
