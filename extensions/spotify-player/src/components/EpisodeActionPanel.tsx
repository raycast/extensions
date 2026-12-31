import { ActionPanel } from "@raycast/api";
import { SimplifiedEpisodeObject } from "../helpers/spotify.api";
import { AddToQueueAction } from "./AddtoQueueAction";
import { FooterAction } from "./FooterAction";
import { PlayAction } from "./PlayAction";
import { PlayFromQueueAction, QueuePosition } from "./PlayFromQueueAction";

type EpisodeActionPanelProps = {
  title: string;
  episode: SimplifiedEpisodeObject;
  queuePosition?: QueuePosition;
};

export function EpisodeActionPanel({ title, episode, queuePosition }: EpisodeActionPanelProps) {
  return (
    <ActionPanel>
      {queuePosition ? (
        <PlayFromQueueAction uri={episode.uri} {...queuePosition} />
      ) : (
        <PlayAction id={episode.id as string} type="episode" />
      )}
      <AddToQueueAction uri={episode.uri} title={title} />
      <FooterAction url={episode?.external_urls?.spotify} uri={episode.uri} title={title} />
    </ActionPanel>
  );
}
