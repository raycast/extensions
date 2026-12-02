import { Action, Clipboard, getPreferenceValues, Icon, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { play } from "../api/play";
import { SimplifiedTrackObject } from "../helpers/spotify.api";
import { getErrorMessage } from "../helpers/getError";
import { showFailureToast } from "@raycast/utils";
import { playSearchTrack, SearchPlayback } from "../api/playSearchTrack";

type PlayActionProps = {
  id?: string;
  type?: "album" | "artist" | "playlist" | "track" | "show" | "episode";
  playingContext?: string;
  onPlay?: () => void;
  tracksToQueue?: SimplifiedTrackObject[];
  searchPlayback?: SearchPlayback;
};

export function PlayAction({ id, type, playingContext, onPlay, tracksToQueue, searchPlayback }: PlayActionProps) {
  const { closeWindowOnAction } = getPreferenceValues<ExtensionPreferences>();

  const handlePlayAction = async () => {
    try {
      let recommendationsUnavailable = false;
      // If we have tracks to queue, pass them all as uris in a single play call
      // instead of play() + N separate addToQueue() calls
      if (tracksToQueue && tracksToQueue.length > 0) {
        const mainUri = id && type ? `spotify:${type}:${id}` : undefined;
        const uris = [...(mainUri ? [mainUri] : []), ...tracksToQueue.map((track) => track.uri as string)];
        await play({ uris });
      } else if (searchPlayback && id && type === "track" && !playingContext) {
        const result = await playSearchTrack(id, searchPlayback);
        if (!result) return;
        recommendationsUnavailable = searchPlayback === "recommendations" && !result.hasRecommendations;
      } else {
        await play({ id, type, contextUri: playingContext });
      }
      if (closeWindowOnAction) {
        await showHUD(recommendationsUnavailable ? "Playing song only — recommendations unavailable" : "Playing");
        await popToRoot();
      } else {
        const toast = await showToast({ title: "Playing...", style: Toast.Style.Animated });
        if (onPlay) onPlay();
        toast.title = "Playing";
        if (recommendationsUnavailable)
          toast.message = "Playing this song only. Spotify recommendations are unavailable.";
        toast.style = Toast.Style.Success;
      }
    } catch (error) {
      const message = getErrorMessage(error);
      if (closeWindowOnAction) {
        await showHUD("Failed to play");
        await popToRoot();
      } else {
        await showFailureToast(error, {
          title: message.toLowerCase().includes("no active device") ? "No active device" : "Failed to play",
          primaryAction: {
            title: "Copy Error",
            shortcut: { macOS: { modifiers: ["cmd"], key: "t" }, Windows: { modifiers: ["ctrl"], key: "t" } },
            onAction: async () => {
              await Clipboard.copy(message);
            },
          },
        });
      }
    }
  };

  return <Action icon={Icon.Play} title="Play" onAction={handlePlayAction} />;
}
