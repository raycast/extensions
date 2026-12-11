import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { addToMySavedTracks } from "../api/addToMySavedTracks";
import { containsMySavedTracks } from "../api/containsMySavedTrack";
import { removeFromMySavedTracks } from "../api/removeFromMySavedTracks";
import { getPlaybackState } from "../api/getPlaybackState";
import { oauthClient } from "../api/oauth";
import { pause } from "../api/pause";
import { play } from "../api/play";
import { seek } from "../api/seek";
import { skipToNext } from "../api/skipToNext";
import { skipToPrevious } from "../api/skipToPrevious";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { CurrentlyPlayingContextObject, EpisodeObject, TrackObject } from "../helpers/spotify.api";
import { setSpotifyClient } from "../helpers/withSpotifyClient";

// the generated type tags item with "TrackObject" and "EpisodeObject", while spotify sends "track" and "episode"
type Playback = Omit<CurrentlyPlayingContextObject, "item"> & { item: TrackObject | EpisodeObject };

type State =
  | { kind: "signedOut" }
  | { kind: "error"; message: string }
  | { kind: "ready"; playback?: Playback; liked?: boolean; observedAt: number };

// a widget run fails after 30 s, and a 429 makes the client wait out Retry-After
const TIMEOUT_MS = 20_000;
// raycast advances the progress bar between polls, so polling only catches track and state changes
const POLL_MS = 10_000;

async function hasTokens() {
  return Boolean((await oauthClient.getTokens())?.accessToken);
}

// reads through the web api only, so it sees playback on any device, without the mac app
async function load(): Promise<State> {
  // the deadline covers the token refresh too
  try {
    return await Promise.race([
      loadSignedIn(),
      delay(TIMEOUT_MS).then((): never => {
        throw new Error("Spotify took too long to respond");
      }),
    ]);
  } catch (err) {
    return { kind: "error", message: getErrorMessage(err) };
  }
}

async function loadSignedIn(): Promise<State> {
  // without tokens, authorize() would open the sign-in view, which a widget run can't do
  if (!(await hasTokens())) return { kind: "signedOut" };
  try {
    await setSpotifyClient();
  } catch (err) {
    // a revoked refresh token clears the tokens (api/oauth.ts), then authorize() falls back to the sign-in view
    // any other refresh failure keeps the tokens and shows as an error
    if (!(await hasTokens())) return { kind: "signedOut" };
    return { kind: "error", message: getErrorMessage(err) };
  }
  return loadPlayback();
}

async function loadPlayback(): Promise<State> {
  const response = await getPlaybackState();
  const observedAt = Date.now();
  const playback = response?.item ? (response as unknown as Playback) : undefined;
  return { kind: "ready", playback, observedAt };
}

// containsMySavedTracks caches for 30 s, and liking or unliking clears that cache
// a failed check leaves the liked state unknown instead of hiding playback
async function isLiked(trackId: string) {
  try {
    return (await containsMySavedTracks({ trackIds: [trackId] }))[0];
  } catch {
    return undefined;
  }
}

// local files have no id, so their uri tells songs apart
const songKey = (playback?: Playback) => playback?.item.uri ?? playback?.item.id;

// every new render expires the previous card's actions, so keep the old state unless playback really changed
function hasChanged(prev: State | undefined, next: State) {
  if (prev?.kind === "error" && next.kind === "error") return prev.message !== next.message;
  if (prev?.kind !== "ready" || next.kind !== "ready") return prev?.kind !== next.kind;
  const [a, b] = [prev.playback, next.playback];
  if (songKey(a) !== songKey(b) || a?.is_playing !== b?.is_playing || prev.liked !== next.liked) return true;
  if (!a || !b) return false;
  const expected = (a.progress_ms ?? 0) + (a.is_playing ? next.observedAt - prev.observedAt : 0);
  return Math.abs(expected - (b.progress_ms ?? 0)) > 2000;
}

export default function NowPlaying() {
  const [state, setState] = useState<State>();
  const loading = useRef(false);
  const latest = useRef(0);
  const pendingLikes = useRef(new Map<string, Promise<boolean | undefined>>());

  function lookupLike(trackId: string) {
    const pending = pendingLikes.current;
    const existing = pending.get(trackId);
    if (existing) return existing;
    const request = isLiked(trackId).finally(() => pending.delete(trackId));
    pending.set(trackId, request);
    return request;
  }

  async function refresh() {
    const run = ++latest.current;
    loading.current = true;
    try {
      const next = await load();
      if (run !== latest.current) return;

      // Render playback and its controls without waiting for the optional library lookup.
      setState((prev) => {
        const nextState =
          prev?.kind === "ready" && next.kind === "ready" && songKey(prev.playback) === songKey(next.playback)
            ? { ...next, liked: prev.liked }
            : next;
        return hasChanged(prev, nextState) ? nextState : prev;
      });

      const playback = next.kind === "ready" ? next.playback : undefined;
      const trackId = playback?.currently_playing_type === "episode" ? undefined : playback?.item.id;
      if (!trackId) return;

      void lookupLike(trackId).then((liked) => {
        if (run !== latest.current) return;
        setState((prev) =>
          prev?.kind === "ready" && prev.playback?.item.id === trackId && prev.liked !== liked
            ? { ...prev, liked }
            : prev,
        );
      });
    } finally {
      if (run === latest.current) loading.current = false;
    }
  }

  useEffect(() => {
    refresh();
    // a load can take longer than one poll, so a poll skips while one is still running
    const id = setInterval(() => !loading.current && refresh(), POLL_MS);
    return () => clearInterval(id);
  }, []);

  // spotify reports the new state a moment after a playback request
  async function control(request: () => Promise<unknown>) {
    await request();
    await delay(500);
    await refresh();
  }

  const playback = state?.kind === "ready" ? state.playback : undefined;
  const liked = state?.kind === "ready" ? state.liked : undefined;
  const item = playback?.item;
  const isEpisode = playback?.currently_playing_type === "episode";
  const track = isEpisode ? undefined : (item as TrackObject | undefined);
  const episode = isEpisode ? (item as EpisodeObject | undefined) : undefined;
  const positionSeconds = (playback?.progress_ms ?? 0) / 1000;
  // the kept sample goes stale while playing, since hasChanged ignores normal progress
  const currentSeconds = () =>
    positionSeconds + (state?.kind === "ready" && playback?.is_playing ? (Date.now() - state.observedAt) / 1000 : 0);
  const { showLikeStatus } = getPreferenceValues<Preferences.Widgets.NowPlayingWidget>();

  const media =
    state?.kind === "ready" && item
      ? {
          // same hearts as the current-track command; episodes can't be liked, so they get none
          title: `${item.name ?? "Unknown"}${track && showLikeStatus && liked !== undefined ? (liked ? " ♥" : " ♡") : ""}`,
          artist: episode ? episode.show.name : track?.artists?.map((artist) => artist.name).join(", "),
          artwork: (episode ? episode.images : track?.album?.images)?.[0]?.url,
          duration: item.duration_ms === undefined ? undefined : item.duration_ms / 1000,
          position: positionSeconds,
          observedAt: state.observedAt,
          isPlaying: playback?.is_playing ?? false,
          appIcon: "spotify-icon.svg",
        }
      : undefined;

  const actions =
    state?.kind === "signedOut" ? (
      <ActionPanel>
        <Action
          title="Sign in to Spotify"
          icon={Icon.Person}
          onAction={async () => {
            await setSpotifyClient();
            await refresh();
          }}
        />
      </ActionPanel>
    ) : (
      <ActionPanel>
        <Action
          title={playback?.is_playing ? "Pause" : "Play"}
          icon={playback?.is_playing ? Icon.Pause : Icon.Play}
          // the same shortcut as the media template's own Play/Pause action
          shortcut={{ macOS: { modifiers: ["cmd"], key: "p" }, Windows: { modifiers: ["ctrl"], key: "p" } }}
          onAction={() => control(playback?.is_playing ? pause : play)}
        />
        {item && (
          <>
            <Action
              title="Skip Forward 15 Seconds"
              icon={Icon.Forward}
              onAction={() => control(() => seek(currentSeconds() + 15, item.duration_ms))}
            />
            <Action
              title="Skip Back 15 Seconds"
              icon={Icon.Rewind}
              onAction={() => control(() => seek(Math.max(currentSeconds() - 15, 0), item.duration_ms))}
            />
          </>
        )}
        {track?.id &&
          liked !== undefined &&
          (liked ? (
            <Action
              title="Remove from Liked Songs"
              icon={Icon.HeartDisabled}
              onAction={() => control(() => removeFromMySavedTracks({ trackIds: [track.id as string] }))}
            />
          ) : (
            <Action
              title="Like Song"
              icon={Icon.Heart}
              onAction={() => control(() => addToMySavedTracks({ trackIds: [track.id as string] }))}
            />
          ))}
        {item?.external_urls?.spotify && (
          <Action.CopyToClipboard title="Copy Song URL" content={item.external_urls.spotify} />
        )}
        <Action
          title="Open Now Playing"
          icon={Icon.Music}
          onAction={() => launchCommand({ name: "nowPlaying", type: LaunchType.UserInitiated })}
        />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      </ActionPanel>
    );

  return (
    <Widget.Media
      isLoading={!state}
      media={media}
      onNext={item ? () => control(skipToNext) : undefined}
      onPrevious={item ? () => control(skipToPrevious) : undefined}
      actions={actions}
    >
      <Widget.EmptyState
        title={
          state?.kind === "signedOut" ? "Signed out" : state?.kind === "error" ? "Couldn't reach Spotify" : "Spotify"
        }
        subtitle={
          state?.kind === "signedOut"
            ? "Sign in to see what's playing"
            : state?.kind === "error"
              ? state.message
              : "Nothing playing"
        }
      />
    </Widget.Media>
  );
}
