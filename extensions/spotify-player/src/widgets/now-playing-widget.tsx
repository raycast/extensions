import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { addToMySavedTracks } from "../api/addToMySavedTracks";
import { containsMySavedTracks } from "../api/containsMySavedTrack";
import { removeFromMySavedTracks } from "../api/removeFromMySavedTracks";
import { getPlaybackState } from "../api/getPlaybackState";
import { oauthClient } from "../api/oauth";
import { seek } from "../api/seek";
import { skipToNext } from "../api/skipToNext";
import { skipToPrevious } from "../api/skipToPrevious";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { setPlaying } from "../helpers/setPlaying";
import { CurrentlyPlayingContextObject, EpisodeObject, TrackObject } from "../helpers/spotify.api";
import { setSpotifyClient } from "../helpers/withSpotifyClient";

// the generated type tags item with "TrackObject" and "EpisodeObject", while spotify sends "track" and "episode"
type Playback = Omit<CurrentlyPlayingContextObject, "item"> & { item: TrackObject | EpisodeObject };

type Snapshot = { signedOut: true } | { signedOut: false; playback?: Playback; observedAt: number };

// a widget run fails after 30 s, and a 429 makes the client wait out Retry-After
const TIMEOUT_MS = 20_000;
// the card waits for the heart before it's saved, so this is short
const LIKED_TIMEOUT_MS = 3_000;
// raycast advances the progress bar between polls, so polling only catches track and state changes
const POLL_MS = 10_000;
// raycast stops a widget whose action runs past about 30 s
const ACTION_TIMEOUT_MS = 20_000;

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    delay(ms).then((): never => {
      throw new Error("Spotify took too long to respond");
    }),
  ]);
}

// A cached playback snapshot can start the heart query before playback finishes authenticating.
let pendingClientSetup: Promise<void> | undefined;

function ensureSpotifyClient() {
  pendingClientSetup ??= setSpotifyClient().finally(() => {
    pendingClientSetup = undefined;
  });
  return pendingClientSetup;
}

async function hasTokens() {
  return Boolean((await oauthClient.getTokens())?.accessToken);
}

// reads through the web api only, so it sees playback on any device, without the mac app
async function loadPlayback(): Promise<Snapshot> {
  // without tokens, authorize() would open the sign-in view, which a widget run can't do
  if (!(await hasTokens())) return { signedOut: true };
  try {
    await ensureSpotifyClient();
  } catch (err) {
    // a revoked refresh token clears the tokens (api/oauth.ts), then authorize() falls back to the sign-in view
    // any other refresh failure keeps the tokens and shows as an error
    if (!(await hasTokens())) return { signedOut: true };
    throw err;
  }
  const response = await getPlaybackState();
  const playback = response?.item ? (response as unknown as Playback) : undefined;
  return { signedOut: false, playback, observedAt: Date.now() };
}

export default function NowPlaying() {
  const { showLikeStatus } = getPreferenceValues<Preferences.Widgets.NowPlayingWidget>();

  // a widget can't show toasts while it runs, so errors show on the card instead
  const playbackQuery = useCachedPromise(() => withDeadline(loadPlayback(), TIMEOUT_MS), [], { onError: () => {} });
  const snapshot = playbackQuery.data;
  const playback = snapshot?.signedOut === false ? snapshot.playback : undefined;
  const item = playback?.item;
  const isEpisode = playback?.currently_playing_type === "episode";
  const track = isEpisode ? undefined : (item as TrackObject | undefined);
  const episode = isEpisode ? (item as EpisodeObject | undefined) : undefined;
  const trackId = track?.id;

  // Episodes and local files can't be liked, so they have no liked state
  const likedQuery = useCachedPromise(
    (id: string) =>
      withDeadline(
        (async () => {
          if (!(await hasTokens())) return undefined;
          await ensureSpotifyClient();
          return (await containsMySavedTracks({ trackIds: [id] }))[0];
        })(),
        LIKED_TIMEOUT_MS,
      ),
    [trackId ?? ""],
    { execute: Boolean(trackId), onError: () => {} },
  );
  const liked = trackId ? likedQuery.data : undefined;

  function refresh() {
    playbackQuery.revalidate();
    if (trackId) likedQuery.revalidate();
  }

  useEffect(() => {
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [playbackQuery.revalidate, likedQuery.revalidate, trackId]);

  // A Computer can be another Spotify Connect device; only allow local startup from an idle snapshot.
  const appFallback = snapshot?.signedOut === false && !playback;

  // an action has about 30 s, and a refetch can take up to TIMEOUT_MS, so actions never wait for one
  async function control(request: () => Promise<unknown>) {
    await withDeadline(request(), ACTION_TIMEOUT_MS);
    // spotify reports the new state a moment after a playback request
    void delay(500).then(refresh);
  }

  const positionSeconds = (playback?.progress_ms ?? 0) / 1000;
  // the sample is up to one poll old while playing
  const currentSeconds = () =>
    positionSeconds +
    (snapshot?.signedOut === false && playback?.is_playing ? (Date.now() - snapshot.observedAt) / 1000 : 0);

  async function togglePlayback() {
    const playing = !playback?.is_playing;
    const now = Date.now();
    const progress = Math.round(currentSeconds() * 1000);
    // spotify briefly reports the old state after a change, so refetch only to replace a read the update cancelled,
    // or to pick up what started playing when nothing was
    const refetch = playbackQuery.isLoading || !playback;
    await playbackQuery.mutate(withDeadline(setPlaying(playing, { appFallback }), ACTION_TIMEOUT_MS), {
      optimisticUpdate: (data) =>
        data?.signedOut === false && data.playback
          ? { ...data, playback: { ...data.playback, is_playing: playing, progress_ms: progress }, observedAt: now }
          : data,
      shouldRevalidateAfter: false,
    });
    if (refetch) void playbackQuery.revalidate();
  }

  async function setLiked(id: string, value: boolean) {
    // the optimistic update cancels a check from before the change, so refetch to replace it
    const refetch = likedQuery.isLoading;
    const change = (value ? addToMySavedTracks : removeFromMySavedTracks)({ trackIds: [id] });
    await likedQuery.mutate(withDeadline(change, ACTION_TIMEOUT_MS), {
      optimisticUpdate: () => value,
      shouldRevalidateAfter: false,
    });
    if (refetch) void likedQuery.revalidate();
  }

  const media =
    snapshot?.signedOut === false && item
      ? {
          // same hearts as the current-track command; episodes can't be liked, so they get none
          title: `${item.name ?? "Unknown"}${track && showLikeStatus && liked !== undefined ? (liked ? " ♥" : " ♡") : ""}`,
          artist: episode ? episode.show.name : track?.artists?.map((artist) => artist.name).join(", "),
          artwork: (episode ? episode.images : track?.album?.images)?.[0]?.url,
          duration: item.duration_ms === undefined ? undefined : item.duration_ms / 1000,
          position: positionSeconds,
          observedAt: snapshot.observedAt,
          isPlaying: playback?.is_playing ?? false,
          appIcon: "spotify-icon.svg",
        }
      : undefined;

  // a failed refresh keeps showing the last playback it read
  const failed = playbackQuery.error !== undefined && !playback;

  const openNowPlaying = (
    <Action
      title="Open Now Playing"
      icon={Icon.Music}
      onAction={() => launchCommand({ name: "nowPlaying", type: LaunchType.UserInitiated })}
    />
  );
  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />;

  const actions = failed ? (
    <ActionPanel>
      {refreshAction}
      {openNowPlaying}
    </ActionPanel>
  ) : snapshot?.signedOut ? (
    <ActionPanel>
      <Action
        title="Sign in to Spotify"
        icon={Icon.Person}
        onAction={async () => {
          await setSpotifyClient();
          await playbackQuery.revalidate();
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
        onAction={togglePlayback}
      />
      {item && (
        <>
          <Action
            title="Skip Forward 15 Seconds"
            icon={Icon.Forward}
            onAction={() => control(() => seek(currentSeconds() + 15, item.duration_ms, { appFallback }))}
          />
          <Action
            title="Skip Back 15 Seconds"
            icon={Icon.Rewind}
            onAction={() => control(() => seek(Math.max(currentSeconds() - 15, 0), item.duration_ms, { appFallback }))}
          />
        </>
      )}
      {trackId &&
        liked !== undefined &&
        (liked ? (
          <Action title="Remove from Liked Songs" icon={Icon.HeartDisabled} onAction={() => setLiked(trackId, false)} />
        ) : (
          <Action title="Like Song" icon={Icon.Heart} onAction={() => setLiked(trackId, true)} />
        ))}
      {item?.external_urls?.spotify && (
        <Action.CopyToClipboard title="Copy Song URL" content={item.external_urls.spotify} />
      )}
      {openNowPlaying}
      {refreshAction}
    </ActionPanel>
  );

  return (
    <Widget.Media
      // the card is saved once this is false, so it waits for the heart it shows
      isLoading={playbackQuery.isLoading || (showLikeStatus && Boolean(trackId) && likedQuery.isLoading)}
      media={media}
      onNext={item ? () => control(() => skipToNext({ appFallback })) : undefined}
      onPrevious={item ? () => control(() => skipToPrevious({ appFallback })) : undefined}
      actions={actions}
    >
      <Widget.EmptyState
        title={snapshot?.signedOut ? "Signed out" : failed ? "Couldn't reach Spotify" : "Spotify"}
        subtitle={
          snapshot?.signedOut
            ? "Sign in to see what's playing"
            : failed
              ? getErrorMessage(playbackQuery.error)
              : "Nothing playing"
        }
      />
    </Widget.Media>
  );
}
