import { Image, List } from "@raycast/api";
import { formatMs } from "../helpers/formatMs";
import { SimplifiedAlbumObject, SimplifiedTrackObject } from "../helpers/spotify.api";
import { TrackActionPanel } from "./TrackActionPanel";
import { SearchPlayback } from "../api/playSearchTrack";
import { QueuePosition } from "./PlayFromQueueAction";
import { nowPlayingAccessory, NowPlayingState } from "./nowPlayingAccessory";

type TrackListItemProps = {
  track: SimplifiedTrackObject;
  album?: SimplifiedAlbumObject;
  showAddToSaved?: boolean;
  showGoToAlbum?: boolean;
  playingContext?: string;
  tracksToQueue?: SimplifiedTrackObject[];
  searchPlayback?: SearchPlayback;
  queueMove?: { index: number; count: number; onMove: (from: number, to: number) => void };
  queuePosition?: QueuePosition;
  nowPlaying?: NowPlayingState;
  // The list item's ID, for lists that track or set which item is selected.
  id?: string;
};

export default function TrackListItem({
  track,
  album,
  showAddToSaved,
  showGoToAlbum,
  playingContext,
  tracksToQueue,
  searchPlayback,
  queueMove,
  queuePosition,
  nowPlaying,
  id,
}: TrackListItemProps) {
  const title = track.name || "";
  const subtitle = track?.artists?.map((a) => a.name).join(", ");

  let icon: Image.ImageLike | undefined = undefined;
  if (album?.images) {
    icon = {
      source: album.images[album.images.length - 1]?.url,
    };
  }

  return (
    <List.Item
      id={id}
      icon={icon}
      title={title}
      subtitle={subtitle}
      accessories={[
        ...(nowPlaying ? [nowPlayingAccessory(nowPlaying)] : []),
        { text: track.duration_ms ? formatMs(track.duration_ms) : undefined },
      ]}
      actions={
        <TrackActionPanel
          title={title}
          track={track}
          album={album}
          showAddToSaved={showAddToSaved}
          showGoToAlbum={showGoToAlbum}
          playingContext={playingContext}
          tracksToQueue={tracksToQueue}
          searchPlayback={searchPlayback}
          queueMove={queueMove}
          queuePosition={queuePosition}
        />
      }
    />
  );
}
