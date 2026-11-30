import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setSpotifyClient } from "./helpers/withSpotifyClient";
import { getCurrentlyPlayingUncached } from "./api/getCurrentlyPlaying";
import { findActiveLyricIndex, findLyrics, type LyricsResult, type SyncedLyricLine } from "./api/lyrics";
import { pause } from "./api/pause";
import { play } from "./api/play";
import { seek } from "./api/seek";
import { skipToNext } from "./api/skipToNext";
import { skipToPrevious } from "./api/skipToPrevious";
import { invalidateCache } from "./helpers/apiCache";
import cleanupSongTitle from "./helpers/cleanupSongTitle";
import { formatMs } from "./helpers/formatMs";
import type { TrackObject } from "./helpers/spotify.api";
import { triggerMenuBarRefresh } from "./helpers/triggerMenuBarRefresh";

const TICK_INTERVAL_MS = 200;
const RESYNC_INTERVAL_MS = 5000;
const TRACK_END_SYNC_BUFFER_MS = 500;
const TRACK_END_SYNC_COOLDOWN_MS = 2000;

type SongInfo = {
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  durationMs: number;
};

type PlaybackSyncState = {
  anchorProgressMs: number;
  anchorTimeMs: number;
  isPlaying: boolean;
  durationMs: number;
};

type PlaybackSnapshot = {
  song: SongInfo;
  sync: PlaybackSyncState;
};

class PlaybackStateError extends Error {}

function isTimestampBeyondDuration(timeMs: number, durationMs: number): boolean {
  return durationMs > 0 && (timeMs > durationMs || (timeMs / 1000) * 1000 > durationMs);
}

function getEstimatedProgressMs(sync: PlaybackSyncState, now = Date.now()): number {
  const raw = sync.isPlaying ? sync.anchorProgressMs + Math.max(0, now - sync.anchorTimeMs) : sync.anchorProgressMs;
  return sync.durationMs > 0 ? Math.min(raw, sync.durationMs) : raw;
}

async function getCurrentPlayback(): Promise<PlaybackSnapshot> {
  await setSpotifyClient();

  const currentlyPlayingData = await getCurrentlyPlayingUncached();
  // Anchor at response receipt so any global 429 Retry-After wait is not counted as playback progress.
  const fetchedAt = Date.now();

  if (!currentlyPlayingData || !currentlyPlayingData.item) {
    throw new PlaybackStateError("Nothing is currently playing on Spotify");
  }

  if (currentlyPlayingData.currently_playing_type === "episode") {
    throw new PlaybackStateError("Lyrics are only available for music tracks, not podcasts or episodes");
  }

  const track = currentlyPlayingData.item as TrackObject;
  const title = track.name;
  const artist = track.artists?.[0]?.name;
  const album = track.album?.name ?? "";
  const durationMs = track.duration_ms ?? 0;
  const duration = durationMs ? Math.round(durationMs / 1000) : 0;

  if (!title || !artist || !duration) {
    throw new Error("Could not get song information from the currently playing track");
  }

  const trackKey = track.id || track.uri || `${title}::${artist}::${album}::${duration}`;
  const progressMs = Math.max(0, currentlyPlayingData.progress_ms ?? 0);
  const clampedProgressMs = durationMs > 0 ? Math.min(progressMs, durationMs) : progressMs;

  return {
    song: { trackKey, title, artist, album, duration, durationMs },
    sync: {
      anchorProgressMs: clampedProgressMs,
      anchorTimeMs: fetchedAt,
      isPlaying: Boolean(currentlyPlayingData.is_playing),
      durationMs,
    },
  };
}

async function fetchLyricsWithFallback(song: SongInfo): Promise<LyricsResult> {
  const cleanedTitle = cleanupSongTitle(song.title);
  const primaryResult = await findLyrics({
    title: cleanedTitle,
    artist: song.artist,
    album: song.album,
    duration: song.duration,
  });

  if (primaryResult.lyrics?.trim() || primaryResult.instrumental || cleanedTitle === song.title) {
    return primaryResult;
  }

  const fallbackResult = await findLyrics({
    title: song.title,
    artist: song.artist,
    album: song.album,
    duration: song.duration,
  });

  if (fallbackResult.lyrics?.trim() || fallbackResult.instrumental || fallbackResult.error) {
    return fallbackResult;
  }

  // Keep transient errors retryable when the fallback lookup returns 404.
  return primaryResult.error ? { lyrics: null, error: true } : fallbackResult;
}

function escapeMarkdownText(text: string): string {
  return text.replace(/[\\!()[\]<>&]/g, "\\$&");
}

function buildPlainLyricsMarkdown(songInfo: SongInfo | null, lyricsText: string): string {
  const title = escapeMarkdownText(songInfo?.title ?? "");
  const artist = escapeMarkdownText(songInfo?.artist ?? "");
  const album = songInfo?.album ? escapeMarkdownText(songInfo.album) : "";

  return `# ${title}\n\n**Artist:** ${artist}\n\n${album ? `**Album:** ${album}\n\n` : ""}---\n\n${lyricsText
    .split("\n")
    .map((line: string) => escapeMarkdownText(line.trim()))
    .filter((line: string) => line.length > 0)
    .join("\n\n")}`;
}

function buildErrorMarkdown(error: string): string {
  return `# Error\n\n${error}\n\n## Tips:\n- Try searching for a different version of the song\n- Check if the song is available on LRCLIB\n- Some songs may not have lyrics available`;
}

function buildLoadingMarkdown(songInfo: SongInfo | null): string {
  return `# Loading lyrics for "${songInfo?.title || "current song"}"\n\nPlease wait while we fetch the lyrics...`;
}

type PlainLyricsSnapshot = {
  songInfo: SongInfo | null;
  lyricsText: string;
  isPlaying: boolean;
  isLoading: boolean;
  error: string;
};

function LyricsShareAndSearchSection({ songInfo, lyricsText }: { songInfo: SongInfo; lyricsText: string }) {
  return (
    <ActionPanel.Section title="Lyrics">
      {lyricsText && (
        <>
          <Action.CopyToClipboard
            title="Copy Lyrics"
            content={lyricsText}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "c" }, Windows: { modifiers: ["ctrl"], key: "c" } }}
          />
          <Action.CopyToClipboard
            title="Copy Song Info"
            content={`${songInfo.title} by ${songInfo.artist}`}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "c" },
              Windows: { modifiers: ["ctrl", "shift"], key: "c" },
            }}
          />
        </>
      )}
      <Action.OpenInBrowser
        title="Search Web for Lyrics"
        url={`https://www.google.com/search?q=${encodeURIComponent(`${songInfo.title} ${songInfo.artist} lyrics`)}`}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "s" }, Windows: { modifiers: ["ctrl"], key: "s" } }}
      />
    </ActionPanel.Section>
  );
}

function RefreshAction({ onRefresh }: { onRefresh: () => void }) {
  return (
    <Action
      icon={Icon.ArrowClockwise}
      title="Refresh"
      onAction={onRefresh}
      shortcut={Keyboard.Shortcut.Common.Refresh}
    />
  );
}

function PlaybackControlActions({
  isPlaying,
  onTogglePlayback,
  onSkip,
  onRefresh,
}: {
  isPlaying: boolean;
  onTogglePlayback: () => void;
  onSkip: (direction: "next" | "previous") => void;
  onRefresh?: () => void;
}) {
  return (
    <ActionPanel.Section title="Playback">
      <Action
        icon={isPlaying ? Icon.Pause : Icon.Play}
        title={isPlaying ? "Pause" : "Play"}
        onAction={onTogglePlayback}
        shortcut={{ macOS: { modifiers: ["opt"], key: "p" }, Windows: { modifiers: ["alt"], key: "p" } }}
      />
      <Action
        icon={Icon.Forward}
        title="Next"
        onAction={() => onSkip("next")}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "arrowRight" },
          Windows: { modifiers: ["ctrl"], key: "arrowRight" },
        }}
      />
      <Action
        icon={Icon.Rewind}
        title="Previous"
        onAction={() => onSkip("previous")}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "arrowLeft" },
          Windows: { modifiers: ["ctrl"], key: "arrowLeft" },
        }}
      />
      {onRefresh && <RefreshAction onRefresh={onRefresh} />}
    </ActionPanel.Section>
  );
}

function PlainLyricsDetail({
  subscribeLiveState,
  getLiveSnapshot,
  onTogglePlayback,
  onSkip,
  onRefresh,
}: {
  subscribeLiveState: (listener: () => void) => () => void;
  getLiveSnapshot: () => PlainLyricsSnapshot;
  onTogglePlayback: () => void;
  onSkip: (direction: "next" | "previous") => void;
  onRefresh: () => void;
}) {
  const { songInfo, lyricsText, isPlaying, isLoading, error } = useSyncExternalStore(
    subscribeLiveState,
    getLiveSnapshot,
    getLiveSnapshot,
  );

  const shareAndSearchActions = songInfo ? (
    <LyricsShareAndSearchSection songInfo={songInfo} lyricsText={lyricsText} />
  ) : null;
  const playbackControlActions = songInfo ? (
    <PlaybackControlActions isPlaying={isPlaying} onTogglePlayback={onTogglePlayback} onSkip={onSkip} />
  ) : null;

  if (error) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={buildErrorMarkdown(error)}
        navigationTitle={songInfo ? `${songInfo.title} - ${songInfo.artist}` : undefined}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <RefreshAction onRefresh={onRefresh} />
            </ActionPanel.Section>
            {shareAndSearchActions}
            {playbackControlActions}
          </ActionPanel>
        }
      />
    );
  }

  if (!songInfo || !lyricsText) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={buildLoadingMarkdown(songInfo)}
        navigationTitle={songInfo ? `${songInfo.title} - ${songInfo.artist}` : undefined}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <RefreshAction onRefresh={onRefresh} />
            </ActionPanel.Section>
            {playbackControlActions}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={buildPlainLyricsMarkdown(songInfo, lyricsText)}
      navigationTitle={`${songInfo.title} - ${songInfo.artist}`}
      actions={
        <ActionPanel>
          <LyricsShareAndSearchSection songInfo={songInfo} lyricsText={lyricsText} />
          <PlaybackControlActions
            isPlaying={isPlaying}
            onTogglePlayback={onTogglePlayback}
            onSkip={onSkip}
            onRefresh={onRefresh}
          />
        </ActionPanel>
      }
    />
  );
}

export default function FindLyricsCommand() {
  const [lyricsResult, setLyricsResult] = useState<LyricsResult | null>(null);
  const [songInfo, setSongInfo] = useState<SongInfo | null>(null);
  const [playbackSync, setPlaybackSync] = useState<PlaybackSyncState | null>(null);
  const [displayProgressMs, setDisplayProgressMs] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [playbackError, setPlaybackError] = useState<string>("");
  const [lyricsError, setLyricsError] = useState<string>("");
  const [autoFollow, setAutoFollow] = useState(true);
  const [searchText, setSearchText] = useState("");

  const mountedRef = useRef(true);
  const syncOwnerRef = useRef(0);
  const activeSyncTokenRef = useRef<number | null>(null);
  const activeForegroundSyncTokenRef = useRef<number | null>(null);
  const inFlightMutationCountRef = useRef(0);
  const pendingRecoverySyncRef = useRef(false);
  const lyricsHandledTrackKeyRef = useRef<string | null>(null);
  const songInfoRef = useRef<SongInfo | null>(null);
  const playbackSyncRef = useRef<PlaybackSyncState | null>(null);
  const desiredPlayingRef = useRef<boolean | null>(null);
  const inFlightToggleCountRef = useRef(0);
  const playbackQueueRef = useRef<Promise<void>>(Promise.resolve());
  const skipQueueRef = useRef<Promise<void>>(Promise.resolve());
  const seekQueueRef = useRef<Promise<void>>(Promise.resolve());
  const latestSeekTokenRef = useRef(0);
  const lastTrackEndSyncAtRef = useRef(0);

  const clearPlaybackForError = useCallback((errorMessage: string) => {
    songInfoRef.current = null;
    playbackSyncRef.current = null;
    lyricsHandledTrackKeyRef.current = null;
    setSongInfo(null);
    setPlaybackSync(null);
    setLyricsResult(null);
    setLyricsError("");
    setPlaybackError(errorMessage);
  }, []);

  const syncPlayback = useCallback(
    async ({
      background = false,
      forceLyricsRefetch = false,
      initialSnapshot,
    }: { background?: boolean; forceLyricsRefetch?: boolean; initialSnapshot?: PlaybackSnapshot } = {}) => {
      const isLatestSyncActive =
        activeSyncTokenRef.current !== null && activeSyncTokenRef.current === syncOwnerRef.current;
      if (background && (isLatestSyncActive || inFlightMutationCountRef.current > 0)) return;

      pendingRecoverySyncRef.current = false;
      const mySyncToken = ++syncOwnerRef.current;
      activeSyncTokenRef.current = mySyncToken;

      if (!background) {
        activeForegroundSyncTokenRef.current = mySyncToken;
        setIsLoading(true);
      }

      try {
        const snapshot = initialSnapshot ?? (await getCurrentPlayback());
        if (!mountedRef.current || syncOwnerRef.current !== mySyncToken) return;

        const previousTrackKey = songInfoRef.current?.trackKey;
        const trackChanged = previousTrackKey !== snapshot.song.trackKey;

        setPlaybackError("");
        songInfoRef.current = snapshot.song;
        playbackSyncRef.current = snapshot.sync;
        setSongInfo(snapshot.song);
        setPlaybackSync(snapshot.sync);
        setDisplayProgressMs(getEstimatedProgressMs(snapshot.sync));

        if (trackChanged) {
          lyricsHandledTrackKeyRef.current = null;
          setLyricsResult(null);
          setLyricsError("");
        }

        const needsLyricsFetch =
          forceLyricsRefetch || trackChanged || lyricsHandledTrackKeyRef.current !== snapshot.song.trackKey;

        if (!needsLyricsFetch) {
          return;
        }

        if (forceLyricsRefetch) {
          lyricsHandledTrackKeyRef.current = null;
          setLyricsError("");
        }

        const nextLyrics = await fetchLyricsWithFallback(snapshot.song);
        if (!mountedRef.current || syncOwnerRef.current !== mySyncToken) return;

        if (nextLyrics.lyrics?.trim()) {
          lyricsHandledTrackKeyRef.current = snapshot.song.trackKey;
          setLyricsResult(nextLyrics);
          setLyricsError("");
        } else if (nextLyrics.error) {
          setLyricsResult(null);
          setLyricsError(`Failed to fetch lyrics for "${snapshot.song.title}" by ${snapshot.song.artist}. Retrying...`);
        } else {
          lyricsHandledTrackKeyRef.current = snapshot.song.trackKey;
          setLyricsResult(null);
          setLyricsError(`Oops! Lyrics not available for "${snapshot.song.title}" by ${snapshot.song.artist}`);
        }
      } catch (err: unknown) {
        if (!mountedRef.current || syncOwnerRef.current !== mySyncToken) return;
        const errorMessage = err instanceof Error ? err.message : "Failed to fetch lyrics. Please try again.";
        const hasLoadedTrack = Boolean(songInfoRef.current);
        const isPlaybackStateError = err instanceof PlaybackStateError;

        if (!background || !hasLoadedTrack || isPlaybackStateError) {
          if (isPlaybackStateError) {
            clearPlaybackForError(errorMessage);
          } else {
            setPlaybackError(errorMessage);
          }
        } else {
          console.error("Error refreshing playback for lyrics:", err);
        }
      } finally {
        if (activeSyncTokenRef.current === mySyncToken) {
          activeSyncTokenRef.current = null;
        }
        if (!background && activeForegroundSyncTokenRef.current === mySyncToken) {
          activeForegroundSyncTokenRef.current = null;
          if (mountedRef.current) {
            setIsLoading(false);
          }
        }
        const latestSyncStillRunning =
          activeSyncTokenRef.current !== null && activeSyncTokenRef.current === syncOwnerRef.current;
        if (
          !latestSyncStillRunning &&
          inFlightMutationCountRef.current === 0 &&
          pendingRecoverySyncRef.current &&
          mountedRef.current
        ) {
          void syncPlayback({ background: true });
        }
      }
    },
    [clearPlaybackForError],
  );

  useEffect(() => {
    mountedRef.current = true;
    void syncPlayback({ background: false });

    return () => {
      mountedRef.current = false;
    };
  }, [syncPlayback]);

  const syncedLines = lyricsResult?.syncedLyrics ?? [];

  useEffect(() => {
    if (!playbackSync?.isPlaying) return;

    const interval = setInterval(() => {
      const currentSync = playbackSyncRef.current;
      if (!currentSync || !currentSync.isPlaying) return;

      const now = Date.now();
      const rawMs = currentSync.anchorProgressMs + Math.max(0, now - currentSync.anchorTimeMs);
      const clampedMs = currentSync.durationMs > 0 ? Math.min(rawMs, currentSync.durationMs) : rawMs;

      setDisplayProgressMs((prevMs) => {
        if (syncedLines.length > 0) {
          const prevIndex = findActiveLyricIndex(syncedLines, prevMs);
          const nextIndex = findActiveLyricIndex(syncedLines, clampedMs);
          if (prevIndex !== nextIndex) return clampedMs;
        }

        if (Math.floor(prevMs / 1000) !== Math.floor(clampedMs / 1000)) {
          return clampedMs;
        }

        return prevMs;
      });

      if (
        currentSync.durationMs > 0 &&
        rawMs >= currentSync.durationMs + TRACK_END_SYNC_BUFFER_MS &&
        now - lastTrackEndSyncAtRef.current >= TRACK_END_SYNC_COOLDOWN_MS
      ) {
        lastTrackEndSyncAtRef.current = now;
        void syncPlayback({ background: true });
      }
    }, TICK_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [playbackSync?.isPlaying, syncedLines, syncPlayback]);

  useEffect(() => {
    const interval = setInterval(() => {
      void syncPlayback({ background: true });
    }, RESYNC_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [syncPlayback]);

  const releaseMutation = useCallback(() => {
    inFlightMutationCountRef.current = Math.max(0, inFlightMutationCountRef.current - 1);
    const latestSyncStillRunning =
      activeSyncTokenRef.current !== null && activeSyncTokenRef.current === syncOwnerRef.current;
    if (
      inFlightMutationCountRef.current === 0 &&
      !latestSyncStillRunning &&
      pendingRecoverySyncRef.current &&
      mountedRef.current
    ) {
      void syncPlayback({ background: true });
    }
  }, [syncPlayback]);

  const handleRefresh = async () => {
    invalidateCache("api:currently-playing");
    await syncPlayback({ background: false, forceLyricsRefetch: true });
  };

  const handleTogglePlayback = async () => {
    const actionTrackKey = songInfoRef.current?.trackKey;
    const basePlaying =
      inFlightToggleCountRef.current > 0 && desiredPlayingRef.current !== null
        ? desiredPlayingRef.current
        : (playbackSyncRef.current?.isPlaying ?? false);
    const nextPlaying = !basePlaying;
    desiredPlayingRef.current = nextPlaying;
    inFlightToggleCountRef.current += 1;
    inFlightMutationCountRef.current += 1;
    const actionToken = ++syncOwnerRef.current;

    // Serialize play/pause commands so rapid presses execute in press order rather than racing.
    const commandPromise = playbackQueueRef.current.then(async () => {
      try {
        await (nextPlaying ? play() : pause());
      } catch (err) {
        const state = await getCurrentlyPlayingUncached().catch(() => undefined);
        if (state?.is_playing !== nextPlaying) throw err;
      }
    });
    playbackQueueRef.current = commandPromise.catch(() => undefined);

    try {
      await commandPromise;
      triggerMenuBarRefresh();
      if (!mountedRef.current) return;

      if (songInfoRef.current?.trackKey !== actionTrackKey || syncOwnerRef.current !== actionToken) {
        pendingRecoverySyncRef.current = true;
        return;
      }

      const currentSync = playbackSyncRef.current;
      if (currentSync) {
        const now = Date.now();
        const currentProgressMs = getEstimatedProgressMs(currentSync, now);
        const nextSync: PlaybackSyncState = {
          ...currentSync,
          anchorProgressMs: currentProgressMs,
          anchorTimeMs: now,
          isPlaying: nextPlaying,
        };
        playbackSyncRef.current = nextSync;
        setPlaybackSync(nextSync);
        setDisplayProgressMs(currentProgressMs);
      }

      await showToast({ title: nextPlaying ? "Playing" : "Paused" });
    } catch (err) {
      await showFailureToast(err, { title: nextPlaying ? "Failed to play" : "Failed to pause" });
    } finally {
      inFlightToggleCountRef.current = Math.max(0, inFlightToggleCountRef.current - 1);
      if (inFlightToggleCountRef.current === 0) {
        desiredPlayingRef.current = null;
      }
      releaseMutation();
    }
  };

  const handleSkip = async (direction: "next" | "previous") => {
    syncOwnerRef.current += 1;
    inFlightMutationCountRef.current += 1;
    const skipPromise = skipQueueRef.current.then(() => (direction === "next" ? skipToNext() : skipToPrevious()));
    skipQueueRef.current = skipPromise.catch(() => undefined);
    try {
      await skipPromise;
      triggerMenuBarRefresh();
      await syncPlayback({ background: false });
      await showToast({ title: direction === "next" ? "Skipped to next" : "Skipped to previous" });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to skip track" });
    } finally {
      releaseMutation();
    }
  };

  const handleSeekToLine = async (line: SyncedLyricLine) => {
    const actionTrack = songInfo;
    if (!actionTrack) return;
    if (isTimestampBeyondDuration(line.timeMs, actionTrack.durationMs)) {
      await showToast({ style: Toast.Style.Failure, title: "Lyric timestamp exceeds track duration" });
      return;
    }

    const actionToken = ++syncOwnerRef.current;
    latestSeekTokenRef.current = actionToken;
    inFlightMutationCountRef.current += 1;

    // Serialize seek dispatches and wait for any in-flight track skips before validating and seeking.
    const seekPromise = seekQueueRef.current.then(async () => {
      await skipQueueRef.current;
      if (!mountedRef.current || syncOwnerRef.current !== actionToken) {
        return;
      }

      const currentSnapshot = await getCurrentPlayback();
      if (!mountedRef.current) return;

      if (syncOwnerRef.current !== actionToken) {
        if (syncOwnerRef.current !== latestSeekTokenRef.current) {
          pendingRecoverySyncRef.current = true;
        }
        return;
      }

      if (currentSnapshot.song.trackKey !== actionTrack.trackKey) {
        await syncPlayback({ background: false, initialSnapshot: currentSnapshot });
        await showToast({ title: "Track changed, refreshed lyrics" });
        return;
      }

      const targetDurationMs = currentSnapshot.song.durationMs || actionTrack.durationMs;
      if (isTimestampBeyondDuration(line.timeMs, targetDurationMs)) {
        await showToast({ style: Toast.Style.Failure, title: "Lyric timestamp exceeds track duration" });
        return;
      }

      const result = await seek(line.timeMs / 1000, targetDurationMs);
      if (!mountedRef.current) return;

      if (result === "error") {
        await showToast({ style: Toast.Style.Failure, title: "Failed to seek" });
        return;
      }

      if (result === "next") {
        await syncPlayback({ background: false });
        return;
      }

      if (songInfoRef.current?.trackKey !== actionTrack.trackKey || syncOwnerRef.current !== actionToken) {
        if (syncOwnerRef.current !== latestSeekTokenRef.current) {
          pendingRecoverySyncRef.current = true;
        }
        return;
      }

      const now = Date.now();
      const nextSync: PlaybackSyncState = {
        anchorProgressMs: line.timeMs,
        anchorTimeMs: now,
        isPlaying: currentSnapshot.sync.isPlaying,
        durationMs: targetDurationMs,
      };
      playbackSyncRef.current = nextSync;
      setPlaybackSync(nextSync);
      setDisplayProgressMs(line.timeMs);
      setAutoFollow(true);
      await showToast({ title: `Seeked to ${formatMs(line.timeMs)}` });
    });
    seekQueueRef.current = seekPromise.catch(() => undefined);

    try {
      await seekPromise;
    } catch (err) {
      if (err instanceof PlaybackStateError) {
        if (!mountedRef.current) return;
        if (syncOwnerRef.current !== actionToken) {
          pendingRecoverySyncRef.current = true;
          return;
        }
        clearPlaybackForError(err.message);
        await showToast({ style: Toast.Style.Failure, title: err.message });
        return;
      }
      await showFailureToast(err, { title: "Failed to seek" });
    } finally {
      releaseMutation();
    }
  };

  const error = playbackError || lyricsError;
  const isPlaying = playbackSync?.isPlaying ?? false;
  const lyricsText = lyricsResult?.lyrics ?? "";

  const liveSnapshot = useMemo<PlainLyricsSnapshot>(
    () => ({ songInfo, lyricsText, isPlaying, isLoading, error }),
    [songInfo, lyricsText, isPlaying, isLoading, error],
  );
  const liveSnapshotRef = useRef(liveSnapshot);
  liveSnapshotRef.current = liveSnapshot;
  const liveListenersRef = useRef<Set<() => void>>(new Set());

  useEffect(() => {
    liveListenersRef.current.forEach((listener) => listener());
  }, [liveSnapshot]);

  const subscribeLiveState = useCallback((listener: () => void) => {
    liveListenersRef.current.add(listener);
    return () => {
      liveListenersRef.current.delete(listener);
    };
  }, []);
  const getLiveSnapshot = useCallback(() => liveSnapshotRef.current, []);

  const refreshAction = <RefreshAction onRefresh={handleRefresh} />;

  const playbackControlActions = songInfo ? (
    <PlaybackControlActions isPlaying={isPlaying} onTogglePlayback={handleTogglePlayback} onSkip={handleSkip} />
  ) : null;

  const playbackActions = songInfo ? (
    <PlaybackControlActions
      isPlaying={isPlaying}
      onTogglePlayback={handleTogglePlayback}
      onSkip={handleSkip}
      onRefresh={handleRefresh}
    />
  ) : (
    <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
  );

  const shareAndSearchActions = songInfo ? (
    <LyricsShareAndSearchSection songInfo={songInfo} lyricsText={lyricsText} />
  ) : null;

  if (error) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={buildErrorMarkdown(error)}
        actions={
          <ActionPanel>
            <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
            {shareAndSearchActions}
            {playbackControlActions}
          </ActionPanel>
        }
      />
    );
  }

  if (!lyricsResult) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={buildLoadingMarkdown(songInfo)}
        actions={
          <ActionPanel>
            <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
            {playbackControlActions}
          </ActionPanel>
        }
      />
    );
  }

  if (syncedLines.length > 0 && songInfo) {
    const activeIndex = findActiveLyricIndex(syncedLines, displayProgressMs);
    const followedId = `line-${activeIndex >= 0 ? activeIndex : 0}`;
    const selectedItemId = autoFollow && !searchText ? followedId : undefined;
    const sectionSubtitle = `${formatMs(displayProgressMs)} / ${formatMs(songInfo.durationMs)} • ${
      isPlaying ? "Playing" : "Paused"
    }${autoFollow ? "" : " • Auto-follow paused"}`;

    return (
      <List
        isLoading={isLoading}
        filtering={true}
        searchBarPlaceholder="Filter lyrics..."
        onSearchTextChange={setSearchText}
        selectedItemId={selectedItemId}
        onSelectionChange={(id) => {
          if (!autoFollow || !id || searchText) return;
          if (id !== followedId) {
            setAutoFollow(false);
          }
        }}
      >
        <List.Section title={`${songInfo.title} — ${songInfo.artist}`} subtitle={sectionSubtitle}>
          {syncedLines.map((line, index) => {
            const isActive = index === activeIndex;
            const isPast = activeIndex >= 0 && index < activeIndex;
            const icon = isActive
              ? { source: isPlaying ? Icon.Play : Icon.Pause, tintColor: Color.Green }
              : isPast
                ? { source: Icon.Dot, tintColor: Color.SecondaryText }
                : { source: Icon.Dot };
            const accessories: List.Item.Accessory[] = isActive
              ? [{ tag: { value: isPlaying ? "Now" : "Paused", color: Color.Green } }, { text: formatMs(line.timeMs) }]
              : [{ text: formatMs(line.timeMs) }];

            return (
              <List.Item
                id={`line-${index}`}
                key={`line-${index}`}
                title={line.text || "♪"}
                icon={icon}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Synced Lyrics">
                      <Action
                        icon={Icon.Play}
                        title={`Seek to ${formatMs(line.timeMs)}`}
                        onAction={() => handleSeekToLine(line)}
                      />
                      <Action
                        icon={autoFollow ? Icon.EyeDisabled : Icon.Eye}
                        title={autoFollow ? "Pause Auto-Follow" : "Resume Auto-Follow"}
                        onAction={() => setAutoFollow((prev) => !prev)}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "a" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "a" },
                        }}
                      />
                      <Action.Push
                        icon={Icon.Document}
                        title="View Plain Lyrics"
                        target={
                          <PlainLyricsDetail
                            subscribeLiveState={subscribeLiveState}
                            getLiveSnapshot={getLiveSnapshot}
                            onTogglePlayback={handleTogglePlayback}
                            onSkip={handleSkip}
                            onRefresh={handleRefresh}
                          />
                        }
                        shortcut={{
                          macOS: { modifiers: ["opt"], key: "m" },
                          Windows: { modifiers: ["alt"], key: "m" },
                        }}
                      />
                    </ActionPanel.Section>
                    {playbackActions}
                    {shareAndSearchActions}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      </List>
    );
  }

  const plainMarkdown = buildPlainLyricsMarkdown(songInfo, lyricsText);

  return (
    <Detail
      isLoading={isLoading}
      markdown={plainMarkdown}
      actions={
        songInfo ? (
          <ActionPanel>
            {shareAndSearchActions}
            {playbackActions}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
