import { Action, ActionPanel, Icon } from "@raycast/api";
import { SimplifiedAlbumObject, SimplifiedTrackObject } from "../helpers/spotify.api";
import { TracksList } from "./TracksList";
import { AddToPlaylistAction } from "./AddToPlaylistAction";
import { FooterAction } from "./FooterAction";
import { AddToQueueAction } from "./AddtoQueueAction";
import { StartRadioAction } from "./StartRadioAction";
import { PlayAction } from "./PlayAction";
import { PlayFromQueueAction, QueuePosition } from "./PlayFromQueueAction";
import { AddToSavedTracksAction } from "./AddToSavedTracksAction";
import { ShowContent } from "../shortcuts/shortcuts";
import { SearchPlayback } from "../api/playSearchTrack";
import { QueueMoveActions } from "./QueueMoveActions";

type TrackActionPanelProps = {
  title: string;
  track: SimplifiedTrackObject;
  album?: SimplifiedAlbumObject;
  showAddToSaved?: boolean;
  showGoToAlbum?: boolean;
  playingContext?: string;
  tracksToQueue?: SimplifiedTrackObject[];
  searchPlayback?: SearchPlayback;
  queueMove?: { index: number; count: number; onMove: (from: number, to: number) => void };
  queuePosition?: QueuePosition;
};

export function TrackActionPanel({
  title,
  track,
  album,
  showAddToSaved,
  showGoToAlbum,
  playingContext,
  tracksToQueue,
  searchPlayback,
  queueMove,
  queuePosition,
}: TrackActionPanelProps) {
  return (
    <ActionPanel>
      {queuePosition ? (
        <PlayFromQueueAction uri={track.uri} {...queuePosition} />
      ) : (
        <PlayAction
          id={track.id as string}
          type="track"
          playingContext={playingContext}
          tracksToQueue={tracksToQueue}
          searchPlayback={searchPlayback}
          albumId={album?.id}
        />
      )}
      {album && showGoToAlbum && (
        <Action.Push
          icon={Icon.AppWindowList}
          title="Go to Album"
          target={<TracksList album={album} showGoToAlbum={false} />}
          shortcut={ShowContent}
        />
      )}
      <StartRadioAction trackId={track.id} />
      {queueMove && <QueueMoveActions index={queueMove.index} count={queueMove.count} onMove={queueMove.onMove} />}
      {showAddToSaved && <AddToSavedTracksAction trackId={track.id} />}
      {track.uri && <AddToQueueAction uri={track.uri} title={title} />}
      {track.uri && <AddToPlaylistAction uri={track.uri} />}
      <FooterAction url={track?.external_urls?.spotify} uri={track.uri} title={title} />
    </ActionPanel>
  );
}
