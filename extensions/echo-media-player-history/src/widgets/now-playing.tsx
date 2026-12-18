import { Action, ActionPanel, Icon, Image, Widget } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { EchoError, fetchLastPlayed, fetchStatus, NowPlaying, playPause, resumeItem } from "../echo";

/// How often the card asks Echo what is playing while the card is on screen. Raycast stops the
/// widget a few seconds after the card is hidden, so this only runs while someone can see it.
/// One second keeps the play/pause button in step with the player.
const POLL_MS = 1_000;

type State =
  | { kind: "loading" }
  | { kind: "playing"; now: NowPlaying; observedAt: number }
  | { kind: "idle" }
  | { kind: "error"; title: string; hint: string };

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

  const refresh = useCallback(async () => {
    try {
      const { nowPlaying } = await fetchStatus();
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
    } catch (e) {
      setState(
        e instanceof EchoError
          ? { kind: "error", title: e.message, hint: e.hint }
          : { kind: "error", title: "Could not reach Echo", hint: "Open Echo and try again." },
      );
    }
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Wait for each reply before asking again, so a slow Echo never piles requests up.
    const tick = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [refresh]);

  const togglePlayback = useCallback(async () => {
    await playPause();
    // Show the new state straight away instead of waiting for the next check.
    await refresh();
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
            <Action
              title="Resume Last Played"
              icon={Icon.Play}
              onAction={async () => {
                const latest = await fetchLastPlayed();
                if (latest) await resumeItem(latest.id, "auto");
                await refresh();
              }}
            />
          </ActionPanel>
        ) : undefined
      }
    >
      {state.kind === "error" ? (
        <Widget.EmptyState title={state.title} subtitle={state.hint} />
      ) : (
        <Widget.EmptyState title="Nothing Playing" subtitle="Press Return to resume the last thing you played" />
      )}
    </Widget.Media>
  );
}
