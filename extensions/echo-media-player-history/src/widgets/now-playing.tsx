import { Action, ActionPanel, Icon, Image, openExtensionPreferences, showToast, Toast, Widget } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { EchoError, fetchLastPlayed, fetchStatus, NowPlaying, playPause, resumeItem } from "../echo";

/// How often the card asks Echo what is playing while the card is on screen. Raycast stops the
/// widget a few seconds after the card is hidden, so this only runs while someone can see it.
/// One second keeps the play/pause button in step with the player.
const POLL_MS = 1_000;
/// Slower while Echo is closed or refusing the token, since nothing changes from one second to the next.
const ERROR_POLL_MS = 10_000;

type State =
  | { kind: "loading" }
  | { kind: "playing"; now: NowPlaying; observedAt: number }
  | { kind: "idle" }
  | { kind: "error"; title: string; brief: string };

/// The cover for what is playing, as Echo sends it with the song.
function artworkFor(item: { artworkPath?: string; artworkURL?: string } | undefined): Image.ImageLike | undefined {
  if (!item) return undefined;
  if (item.artworkPath) return { source: item.artworkPath };
  if (item.artworkURL) return { source: item.artworkURL };
  return undefined;
}

export default function NowPlayingWidget() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [artwork, setArtwork] = useState<{ id: string; image?: Image.ImageLike }>();

  const refreshId = useRef(0);

  /// Asks Echo again and updates the card. Returns the error when there was one.
  const refresh = useCallback(async (): Promise<{ title: string; hint: string } | undefined> => {
    const id = ++refreshId.current;
    try {
      const { nowPlaying } = await fetchStatus();
      if (id !== refreshId.current) return undefined;
      const observedAt = Date.now();
      setState(nowPlaying ? { kind: "playing", now: nowPlaying, observedAt } : { kind: "idle" });

      // The cover comes with the song from Echo 1.0.38 on. Echo's history list leaves the playing
      // song out, so there is no other place to find it; older Echo shows the card without a cover.
      const image = nowPlaying ? artworkFor(nowPlaying) : undefined;
      if (nowPlaying) {
        // Keep the same object while the song plays, so the card is not redrawn every second.
        setArtwork((prev) =>
          prev?.id === nowPlaying.id && (prev.image ? true : !image) ? prev : { id: nowPlaying.id, image },
        );
      }
      return undefined;
    } catch (e) {
      if (id !== refreshId.current) return undefined;
      const error =
        e instanceof EchoError
          ? { title: e.message, hint: e.hint, brief: e.brief }
          : { title: "Could not reach Echo", hint: "Open Echo and try again.", brief: "Open Echo and try again" };
      setState({ kind: "error", title: error.title, brief: error.brief });
      return error;
    }
  }, []);

  // Restarts whenever the card moves into or out of an error, so it is back to every second as soon
  // as Echo answers, whether a check or Retry found it.
  const pollMs = state.kind === "error" ? ERROR_POLL_MS : POLL_MS;
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Wait for each reply before asking again, so a slow Echo never piles requests up.
    const tick = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(tick, pollMs);
    };
    if (pollMs === ERROR_POLL_MS) timer = setTimeout(tick, pollMs);
    else tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [refresh, pollMs]);

  const togglePlayback = useCallback(async () => {
    await playPause();
    // Show the new state straight away instead of waiting for the next check.
    await refresh();
  }, [refresh]);

  const resumeLast = useCallback(async () => {
    const latest = await fetchLastPlayed();
    if (latest) await resumeItem(latest.id, "auto");
    else await showToast({ style: Toast.Style.Failure, title: "Echo has nothing to resume yet" });
    await refresh();
  }, [refresh]);

  const retry = useCallback(async () => {
    const error = await refresh();
    // The card looks the same when Echo still cannot be reached, so say that it was tried.
    if (error) await showToast({ style: Toast.Style.Failure, title: error.title, message: error.hint });
  }, [refresh]);

  if (state.kind === "playing") {
    const { now, observedAt } = state;
    return (
      <Widget.Media
        isLoading={false}
        media={{
          title: now.title,
          artist: now.artist || now.appName,
          artwork: artwork?.id === now.id ? artwork.image : undefined,
          duration: now.duration && now.duration > 0 ? now.duration : undefined,
          position: Math.max(0, now.position ?? 0),
          observedAt,
          isPlaying: now.playing,
        }}
        onTogglePlayback={togglePlayback}
      />
    );
  }

  return (
    <Widget.Media
      isLoading={state.kind === "loading"}
      actions={
        state.kind === "idle" ? (
          <ActionPanel>
            <Action title="Resume Last Played" icon={Icon.Play} onAction={resumeLast} />
          </ActionPanel>
        ) : state.kind === "error" ? (
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retry} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        ) : undefined
      }
    >
      {state.kind === "error" ? (
        <Widget.EmptyState title={state.title} subtitle={state.brief} />
      ) : (
        <Widget.EmptyState title="Nothing Playing" subtitle="Press Return to resume" />
      )}
    </Widget.Media>
  );
}
