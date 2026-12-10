import { Action, Clipboard, getPreferenceValues, Icon, popToRoot, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setPlayerPaused } from "../api/getPlayerState";
import { isJumping, JumpInProgressError, jumpFinished, JumpResult, skipToQueueItem } from "../api/skipToQueueItem";
import { getErrorMessage } from "../helpers/getError";

export type QueuePosition = {
  // The item's position among the upcoming items the user is looking at, or "playing" for the item playing now.
  index: number | "playing";
  // The list the user is looking at: the item playing, or null, followed by the upcoming items. It tells a song queued
  // more than once apart from its other copies if the queue moved on before Play was pressed.
  listed?: (string | null)[];
  // Called after Spotify moved through the queue, so the list can reload.
  onPlay: () => void;
  // For the item playing now: whether playback is paused, and a way to show the new state while Spotify changes it.
  isPaused?: boolean;
  setPaused?: (paused: boolean) => Promise<unknown>;
};

type PlayFromQueueActionProps = QueuePosition & {
  uri?: string;
};

async function showError(error: unknown, title: string) {
  const message = getErrorMessage(error);
  await showFailureToast(error, {
    title: message.toLowerCase().includes("no active device") ? "No active device" : title,
    primaryAction: {
      title: "Copy Error",
      onAction: async () => {
        await Clipboard.copy(message);
      },
    },
  });
}

// Pauses the item playing now, or resumes it when it's paused. Resuming sends no song, so Spotify keeps the queue.
function TogglePlaybackAction({ isPaused, onPlay, setPaused }: QueuePosition) {
  const { closeWindowOnAction } = getPreferenceValues<ExtensionPreferences>();
  const done = isPaused ? "Playing" : "Paused";

  const handleAction = async () => {
    try {
      await (setPaused ? setPaused(!isPaused) : setPlayerPaused(!isPaused).then(onPlay));
      if (closeWindowOnAction) {
        await showHUD(done);
        await popToRoot();
      } else {
        await showToast({ title: done, style: Toast.Style.Success });
      }
    } catch (error) {
      if (closeWindowOnAction) {
        await showHUD(isPaused ? "Failed to play" : "Failed to pause");
        await popToRoot();
        return;
      }
      await showError(error, isPaused ? "Failed to play" : "Failed to pause");
    }
  };

  return isPaused ? (
    <Action icon={Icon.Play} title="Play" onAction={handleAction} />
  ) : (
    <Action icon={Icon.Pause} title="Pause" onAction={handleAction} />
  );
}

// What to show when a jump didn't land on the selected song.
// An unclear landing isn't reported, since it may well have reached the song.
const missedJump: Record<Exclude<JumpResult, "reached" | "unclear">, { title: string; message: string }> = {
  short: { title: "Stopped before the song you picked", message: "Spotify missed some skips. Press Play on it again." },
  past: { title: "Went past the song you picked", message: "Spotify skipped further than asked." },
};

// Shown when Play is pressed while a jump is running. That press is ignored, so the spinner lasts only until the
// running jump has finished.
async function showBusy() {
  const { closeWindowOnAction } = getPreferenceValues<ExtensionPreferences>();
  if (closeWindowOnAction) {
    await showHUD("Still skipping ahead...");
    return;
  }
  const toast = await showToast({ title: "Still skipping ahead...", style: Toast.Style.Animated });
  await jumpFinished();
  await toast.hide();
}

// Plays a song from the queue by skipping forward to it, so the rest of the queue stays in place.
export function PlayFromQueueAction({ uri, ...position }: PlayFromQueueActionProps) {
  const { index, onPlay, listed } = position;
  const { closeWindowOnAction } = getPreferenceValues<ExtensionPreferences>();

  if (index === "playing") return <TogglePlaybackAction {...position} />;

  const handlePlayAction = async () => {
    // Another jump is still running. Starting this one now could skip too far, so ask the user to wait.
    if (isJumping()) {
      await showBusy();
      return;
    }

    const toast = closeWindowOnAction
      ? undefined
      : await showToast({ title: "Skipping ahead...", style: Toast.Style.Animated });

    try {
      if (!uri) throw new Error("Spotify can't play this item from the queue");
      const { landed } = await skipToQueueItem(uri, index, listed);

      // Report success as soon as the skips are sent, then check the song in the background. Only a wrong song is
      // reported. A failed check says nothing about the skips, so it stays quiet.
      if (closeWindowOnAction) {
        await showHUD("Playing");
      } else if (toast) {
        onPlay();
        toast.title = "Playing";
        toast.style = Toast.Style.Success;
      }

      const result = await landed.catch(() => undefined);
      const missed = result === "short" || result === "past" ? missedJump[result] : undefined;

      if (closeWindowOnAction) {
        if (missed) await showHUD(missed.title);
        await popToRoot();
        return;
      }

      // Reload again, since Spotify may report the new queue late.
      onPlay();
      if (missed) await showToast({ ...missed, style: Toast.Style.Failure });
    } catch (error) {
      if (error instanceof JumpInProgressError) {
        toast?.hide();
        await showBusy();
        return;
      }
      if (closeWindowOnAction) {
        await showHUD("Failed to play");
        await popToRoot();
        return;
      }
      toast?.hide();
      onPlay();
      await showError(error, "Failed to play");
    }
  };

  return <Action icon={Icon.Play} title="Play" onAction={handlePlayAction} />;
}
