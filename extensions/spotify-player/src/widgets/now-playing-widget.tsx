import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { addToMySavedTracks } from "../api/addToMySavedTracks";
import { containsMySavedTracks } from "../api/containsMySavedTrack";
import { removeFromMySavedTracks } from "../api/removeFromMySavedTracks";
import { getCurrentlyPlayingUncached } from "../api/getCurrentlyPlaying";
import { oauthClient } from "../api/oauth";
import { getPlayerState, setPlayerPaused } from "../api/playerState";
import { seek } from "../api/seek";
import { skipToNext } from "../api/skipToNext";
import { skipToPrevious } from "../api/skipToPrevious";
import { delay } from "../helpers/delay";
import { getErrorMessage } from "../helpers/getError";
import { EpisodeObject, TrackObject } from "../helpers/spotify.api";
import { setSpotifyClient } from "../helpers/withSpotifyClient";

type Playback = NonNullable<Awaited<ReturnType<typeof getCurrentlyPlayingUncached>>>;

type Snapshot =
  | { kind: "signedOut" }
  | { kind: "idle" }
  | { kind: "playing"; playback: Playback; liked?: boolean; observedAt: number };

// a widget run fails after 30 s, and a 429 makes the client wait out Retry-After
const LOAD_TIMEOUT_MS = 20_000;
// the card waits for the heart, which shouldn't hold up a new song for long
const LIKED_TIMEOUT_MS = 3_000;
// raycast advances the progress bar itself, and polling picks up changes made elsewhere
const POLL_MS = 10_000;
// spotify can report the old state for a moment after a change
const SETTLE_MS = 500;
// raycast stops a widget whose action runs past about 30 s
const ACTION_TIMEOUT_MS = 25_000;

function withDeadline<T>(promise: Promise<T>, ms: number, message = "Spotify took too long to respond"): Promise<T> {
  return Promise.race([
    promise,
    delay(ms).then((): never => {
      throw new Error(message);
    }),
  ]);
}

async function hasTokens() {
  return Boolean((await oauthClient.getTokens())?.accessToken);
}

// returns false when signed out
async function setUpClient() {
  // without tokens, authorize() would open the sign-in view, which a widget run can't show
  if (!(await hasTokens())) return false;
  try {
    await setSpotifyClient();
  } catch (err) {
    // a revoked refresh token clears the tokens (api/oauth.ts), and any other failure keeps them
    if (!(await hasTokens())) return false;
    throw err;
  }
  return true;
}

async function readPlayback() {
  const response = await getCurrentlyPlayingUncached();
  return response?.item ? response : undefined;
}

// a failed check leaves the liked state unknown instead of failing the card
async function isLiked(trackId: string) {
  try {
    const [liked] = await withDeadline(containsMySavedTracks({ trackIds: [trackId] }), LIKED_TIMEOUT_MS);
    return liked;
  } catch {
    return undefined;
  }
}

// one load reads the song and its liked state together, so the card never pairs a song with another's heart
async function loadPlayback(): Promise<Snapshot> {
  if (!(await setUpClient())) return { kind: "signedOut" };
  const playback = await readPlayback();
  if (!playback) return { kind: "idle" };
  const observedAt = Date.now();
  // local files have no id, and episodes get no heart
  const trackId = playback.currently_playing_type === "episode" ? undefined : playback.item.id;
  return { kind: "playing", playback, liked: trackId ? await isLiked(trackId) : undefined, observedAt };
}

const load = () => withDeadline(loadPlayback(), LOAD_TIMEOUT_MS);

export default function SpotifyPlayerWidget() {
  const { showLikeStatus } = getPreferenceValues<Preferences.Widgets.NowPlayingWidget>();
  const { data, error, isLoading, revalidate } = useCachedPromise(load);

  // a failed load shows its error, not the last playback it read
  const card: Snapshot | { kind: "error"; message: string } = error
    ? { kind: "error", message: getErrorMessage(error) }
    : (data ?? { kind: "idle" });

  // the next poll waits for the current one, so a slow load is never cut off by the next poll
  useEffect(() => {
    if (isLoading) return;
    let stopped = false;
    let timer: NodeJS.Timeout;
    const poll = async () => {
      // raycast blanks a card without a song while it's loading, so only reload it once there's something else to show
      if (card.kind !== "playing") {
        const kind = await load().then(
          (next) => next.kind,
          () => "error",
        );
        if (stopped) return;
        if (kind === card.kind) return schedule();
      }
      revalidate();
    };
    const schedule = () => {
      timer = setTimeout(poll, POLL_MS);
    };
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [card.kind, isLoading, revalidate]);
  const playback = card.kind === "playing" ? card.playback : undefined;
  const liked = card.kind === "playing" ? card.liked : undefined;
  const item = playback?.item;
  const isEpisode = playback?.currently_playing_type === "episode";
  const track = isEpisode ? undefined : (item as TrackObject | undefined);
  const episode = isEpisode ? (item as EpisodeObject | undefined) : undefined;
  // no Like action while the liked state is unknown: for episodes, local files, or after a failed check
  const likeId = liked === undefined ? undefined : item?.id;

  // rereads once spotify has caught up, without making the action wait for it
  async function send(request: () => Promise<unknown>) {
    try {
      await withDeadline(request(), ACTION_TIMEOUT_MS, "Spotify hasn't answered yet. It may still go through.");
    } finally {
      void delay(SETTLE_MS).then(revalidate);
    }
  }

  // counts from where spotify is now: the card's sample can be a poll old, or show a song that has since changed
  function skipBy(seconds: number) {
    return send(async () => {
      const now = await getPlayerState();
      if (!item || !now || now.uri !== item.uri || now.progressMs === undefined) return;
      await seek(Math.max(now.progressMs / 1000 + seconds, 0), item.duration_ms);
    });
  }

  const media =
    card.kind === "playing" && item
      ? {
          title: `${item.name ?? "Unknown"}${showLikeStatus && liked !== undefined ? (liked ? " ♥" : " ♡") : ""}`,
          artist: episode ? episode.show.name : track?.artists?.map((artist) => artist.name).join(", "),
          artwork: (episode ? episode.images : track?.album?.images)?.[0]?.url,
          duration: item.duration_ms === undefined ? undefined : item.duration_ms / 1000,
          position: (card.playback.progress_ms ?? 0) / 1000,
          observedAt: card.observedAt,
          isPlaying: card.playback.is_playing ?? false,
          appIcon: "spotify-icon.svg",
        }
      : undefined;

  const openNowPlaying = (
    <Action
      title="Open Now Playing"
      icon={Icon.Music}
      onAction={() => launchCommand({ name: "nowPlaying", type: LaunchType.UserInitiated })}
    />
  );
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  const actions =
    card.kind === "error" ? (
      <ActionPanel>
        {refresh}
        {openNowPlaying}
      </ActionPanel>
    ) : card.kind === "signedOut" ? (
      <ActionPanel>
        <Action
          title="Sign in to Spotify"
          icon={Icon.Person}
          onAction={async () => {
            await setSpotifyClient();
            await revalidate();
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
          onAction={() => send(() => setPlayerPaused(Boolean(playback?.is_playing)))}
        />
        {item && (
          <>
            <Action title="Skip Forward 15 Seconds" icon={Icon.Forward} onAction={() => skipBy(15)} />
            <Action title="Skip Back 15 Seconds" icon={Icon.Rewind} onAction={() => skipBy(-15)} />
          </>
        )}
        {likeId &&
          (liked ? (
            <Action
              title="Remove from Liked Songs"
              icon={Icon.HeartDisabled}
              onAction={() => send(() => removeFromMySavedTracks({ trackIds: [likeId] }))}
            />
          ) : (
            <Action
              title="Like Song"
              icon={Icon.Heart}
              onAction={() => send(() => addToMySavedTracks({ trackIds: [likeId] }))}
            />
          ))}
        {item?.external_urls?.spotify && (
          <Action.CopyToClipboard title="Copy Spotify URL" content={item.external_urls.spotify} />
        )}
        {openNowPlaying}
        {refresh}
      </ActionPanel>
    );

  return (
    <Widget.Media
      isLoading={isLoading}
      media={media}
      onNext={item ? () => send(skipToNext) : undefined}
      onPrevious={item ? () => send(skipToPrevious) : undefined}
      actions={actions}
    >
      <Widget.EmptyState
        title={card.kind === "signedOut" ? "Signed out" : card.kind === "error" ? "Couldn't reach Spotify" : "Spotify"}
        subtitle={
          card.kind === "signedOut"
            ? "Sign in to see what's playing"
            : card.kind === "error"
              ? card.message
              : "Nothing playing"
        }
      />
    </Widget.Media>
  );
}
