import { ActionPanel } from "@raycast/api";
import { SimplifiedEpisodeObject } from "../helpers/spotify.api";
import { AddToQueueAction } from "./AddtoQueueAction";
import { FooterAction } from "./FooterAction";
import { PlayAction } from "./PlayAction";
import { QueueMoveActions } from "./QueueMoveActions";

type EpisodeActionPanelProps = {
  title: string;
  episode: SimplifiedEpisodeObject;
  queueMove?: { index: number; count: number; onMove: (from: number, to: number) => void };
};

export function EpisodeActionPanel({ title, episode, queueMove }: EpisodeActionPanelProps) {
  return (
    <ActionPanel>
      <PlayAction id={episode.id as string} type="episode" />
      {queueMove && <QueueMoveActions index={queueMove.index} count={queueMove.count} onMove={queueMove.onMove} />}
      <AddToQueueAction uri={episode.uri} title={title} />
      <FooterAction url={episode?.external_urls?.spotify} uri={episode.uri} title={title} />
    </ActionPanel>
  );
}
