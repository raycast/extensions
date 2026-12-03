import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { View } from "./components/View";
import TrackListItem from "./components/TrackListItem";
import EpisodeListItem from "./components/EpisodeListItem";
import { useQueue } from "./hooks/useQueue";
import { getErrorMessage } from "./helpers/getError";
import { EpisodeObject, TrackObject } from "./helpers/spotify.api";
import { commitQueueOrder, moveItem } from "./api/queueOrder";

type QueueEntry = TrackObject | EpisodeObject;

function QueueList({
  queueData,
  queueIsLoading,
  queueRevalidate,
}: {
  queueData: QueueEntry[];
  queueIsLoading: boolean;
  queueRevalidate: () => void;
}) {
  const [items, setItems] = useState(queueData);
  const moving = useRef(false);

  useEffect(() => {
    setItems(queueData);
  }, [queueData]);

  async function onMove(from: number, to: number) {
    if (moving.current || from === to) return;
    const previous = items;
    const next = moveItem(items, from, to);
    moving.current = true;
    setItems(next);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating queue" });
    try {
      const result = await commitQueueOrder(previous, next);
      if (!result) {
        setItems(previous);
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
      queueRevalidate();
    } catch (error) {
      setItems(previous);
      queueRevalidate();
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't reorder queue";
      toast.message = getErrorMessage(error);
    } finally {
      moving.current = false;
    }
  }

  return (
    <List isLoading={queueIsLoading}>
      {items.map((queueItem, index) => {
        const queueMove = { index, count: items.length, onMove: (from: number, to: number) => void onMove(from, to) };
        return queueItem.type == "episode" ? (
          <EpisodeListItem episode={queueItem} key={`${queueItem.id}-${index}`} queueMove={queueMove} />
        ) : (
          <TrackListItem
            track={queueItem}
            album={queueItem.album}
            key={`${queueItem.id}-${index}`}
            queueMove={queueMove}
          />
        );
      })}
    </List>
  );
}

function Queue() {
  const { queueData, queueError, queueIsLoading, queueRevalidate } = useQueue();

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

  if (!queueData || queueData.length == 0) {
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

  return <QueueList queueData={queueData} queueIsLoading={queueIsLoading} queueRevalidate={queueRevalidate} />;
}

export default function Command() {
  return (
    <View>
      <Queue />
    </View>
  );
}
