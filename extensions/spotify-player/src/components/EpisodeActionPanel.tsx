import { ActionPanel } from "@raycast/api";
import { SimplifiedEpisodeObject } from "../helpers/spotify.api";
import { AddToQueueAction } from "./AddtoQueueAction";
import { FooterAction } from "./FooterAction";
import { PlayAction } from "./PlayAction";
import { QueueMoveActions } from "./QueueMoveActions";
import { PlayFromQueueAction, QueuePosition } from "./PlayFromQueueAction";

type EpisodeActionPanelProps = {
  title: string;
  episode: SimplifiedEpisodeObject;
  queueMove?: { index: number; count: number; onMove: (from: number, to: number) => void };
  queuePosition?: QueuePosition;
};

export function EpisodeActionPanel({ title, episode, queueMove, queuePosition }: EpisodeActionPanelProps) {
  return (
    <ActionPanel>
      {queuePosition ? (
        <PlayFromQueueAction uri={episode.uri} {...queuePosition} />
      ) : (
        <PlayAction id={episode.id as string} type="episode" />
      )}
      <AddToQueueAction uri={episode.uri} title={title} />
      {queueMove && <QueueMoveActions index={queueMove.index} count={queueMove.count} onMove={queueMove.onMove} />}
      <FooterAction url={episode?.external_urls?.spotify} uri={episode.uri} title={title} />
    </ActionPanel>
  );
}
