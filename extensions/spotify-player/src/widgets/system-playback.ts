import { environment, getApplications, type Application } from "@raycast/api";
import fetch from "node-fetch";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";

import { WidgetSetupRequired } from "./use-widget-data";

const execute = promisify(execFile);
export type PlaybackCommand = "toggle-play-pause" | "next-track" | "previous-track";
type Metadata = {
  bundleIdentifier?: string;
  title: string;
  artist?: string;
  album?: string;
  artworkData?: string;
  duration?: number;
  elapsedTime?: number;
  elapsedTimeNow?: number;
  playing: boolean;
};
let applications: { fetchedAt: number; items: Application[] } | undefined;
let lastArtwork: { key: string; source?: string; retryAt: number } | undefined;

async function helper() {
  if (process.platform !== "darwin")
    throw new WidgetSetupRequired("System Now Playing is currently available on macOS.");
  for (const path of ["/opt/homebrew/bin/media-control", "/usr/local/bin/media-control"]) {
    try {
      await access(path);
      return path;
    } catch {
      // Try the other Homebrew prefix.
    }
  }
  throw new WidgetSetupRequired("Install media-control with Homebrew, then refresh.");
}

async function readMetadata(signal?: AbortSignal): Promise<Metadata | null> {
  const { stdout } = await execute(await helper(), ["get", "--now"], {
    signal,
    timeout: 8_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const result = JSON.parse(stdout || "null") as Metadata | null;
  return result && typeof result.title === "string" && typeof result.playing === "boolean" ? result : null;
}

async function currentApplication(bundleId: string | undefined) {
  if (!bundleId) return;
  if (!applications || Date.now() - applications.fetchedAt > 60_000) {
    applications = { items: await getApplications(), fetchedAt: Date.now() };
  }
  return applications.items.find((app) => app.bundleId === bundleId);
}

async function cacheArtwork(encoded: string | undefined) {
  if (!encoded) return;
  const data = Buffer.from(encoded, "base64");
  if (!data.length) return;
  const suffix = data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? "png" : "jpg";
  const hash = createHash("sha256").update(data).digest("hex").slice(0, 24);
  const directory = join(environment.supportPath, "system-now-playing-artwork");
  await mkdir(directory, { recursive: true });
  const name = `${hash}.${suffix}`;
  const path = join(directory, name);
  try {
    await access(path);
  } catch {
    await writeFile(path, data);
    const previous = await Promise.all(
      (await readdir(directory))
        .filter((file) => file !== name)
        .map(async (file) => ({
          file,
          modified: (await stat(join(directory, file))).mtimeMs,
        })),
    );
    // Keep recent covers while cached host snapshots may still reference them.
    await Promise.all(
      previous
        .sort((a, b) => b.modified - a.modified)
        .slice(7)
        .map(({ file }) => unlink(join(directory, file))),
    );
  }
  return path;
}

async function playerArtwork(metadata: Metadata, signal: AbortSignal) {
  // Only query the owner of Now Playing; never launch another player to look for a cover.
  if (metadata.bundleIdentifier === "com.spotify.client") {
    const { stdout } = await execute(
      "/usr/bin/osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        `function run(args) {
        const app = Application("com.spotify.client");
        if (!app.running()) return "";
        const track = app.currentTrack();
        if (track.name() !== args[0] || (args[1] && track.artist() !== args[1])) return "";
        return track.artworkUrl();
      }`,
        metadata.title,
        metadata.artist ?? "",
      ],
      { signal, timeout: 4_000 },
    );
    const url = stdout.trim();
    if (url.startsWith("https://")) return url;
  }
  if (metadata.bundleIdentifier === "com.apple.Music") {
    const directory = await mkdtemp(join(tmpdir(), "raycast-now-playing-"));
    const artworkPath = join(directory, "cover");
    try {
      await execute(
        "/usr/bin/osascript",
        [
          "-e",
          `on run argv
          if application "Music" is not running then return
          tell application "Music"
            if name of current track is not item 1 of argv then return
            if item 2 of argv is not "" and artist of current track is not item 2 of argv then return
            if (count of artworks of current track) is 0 then return
            set coverData to raw data of artwork 1 of current track
          end tell
          set coverFile to open for access POSIX file (item 3 of argv) with write permission
          try
            write coverData to coverFile
            close access coverFile
          on error messageText number errorNumber
            close access coverFile
            error messageText number errorNumber
          end try
        end run`,
          metadata.title,
          metadata.artist ?? "",
          artworkPath,
        ],
        { signal, timeout: 4_000 },
      );
      return await cacheArtwork((await readFile(artworkPath)).toString("base64"));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}

async function catalogArtwork(metadata: Metadata, signal: AbortSignal) {
  if (!metadata.artist) return;
  const query = new URLSearchParams({
    term: `${metadata.artist} ${metadata.title}`,
    entity: "song",
    limit: "10",
  });
  const response = await fetch(`https://itunes.apple.com/search?${query}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(4_000)]),
  });
  if (!response.ok) return;
  const body = (await response.json()) as {
    results?: { artistName?: string; trackName?: string; collectionName?: string; artworkUrl100?: string }[];
  };
  const normalize = (value?: string) => value?.normalize("NFKC").toLocaleLowerCase().trim();
  // Don't replace missing artwork with the first, potentially unrelated search result.
  const match = body.results?.find(
    (track) =>
      normalize(track.artistName) === normalize(metadata.artist) &&
      normalize(track.trackName) === normalize(metadata.title) &&
      (!metadata.album || normalize(track.collectionName) === normalize(metadata.album)),
  );
  return match?.artworkUrl100?.replace(/100x100[^/]*\.(jpg|png)$/, "600x600bb.$1");
}

async function resolveArtwork(metadata: Metadata, signal: AbortSignal) {
  const key = JSON.stringify([metadata.bundleIdentifier, metadata.title, metadata.artist, metadata.album]);
  const supplied = await cacheArtwork(metadata.artworkData).catch(() => undefined);
  if (supplied) {
    lastArtwork = { key, source: supplied, retryAt: Infinity };
    return supplied;
  }
  if (lastArtwork?.key === key && Date.now() < lastArtwork.retryAt) return lastArtwork.source;
  const source =
    (await playerArtwork(metadata, signal).catch(() => undefined)) ??
    (await catalogArtwork(metadata, signal).catch(() => undefined));
  signal.throwIfAborted();
  // Retry missing artwork without hammering the app/catalog on every five-second poll.
  lastArtwork = { key, source, retryAt: Date.now() + (source ? 60 * 60_000 : 30_000) };
  return source;
}

export async function loadSystemPlayback(signal: AbortSignal) {
  const metadata = await readMetadata(signal);
  if (!metadata) return null;
  const observedAt = Date.now();
  const [app, artwork] = await Promise.all([
    currentApplication(metadata.bundleIdentifier).catch(() => undefined),
    resolveArtwork(metadata, signal),
  ]);
  const elapsed = metadata.elapsedTimeNow ?? metadata.elapsedTime ?? 0;
  return {
    bundleIdentifier: metadata.bundleIdentifier,
    appName: app?.localizedName ?? app?.name ?? "Media Player",
    appPath: app?.path,
    media: {
      title: metadata.title,
      artist: metadata.artist ?? metadata.album ?? app?.name,
      artwork,
      duration: Number.isFinite(metadata.duration) && metadata.duration! > 0 ? metadata.duration : undefined,
      position: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0,
      observedAt,
      isPlaying: metadata.playing,
    },
  };
}

export async function controlSystemPlayback(command: PlaybackCommand, expectedBundleId?: string) {
  const current = await readMetadata();
  // If the player switched after the card rendered, refresh before controlling the new app.
  if (!current || current.bundleIdentifier !== expectedBundleId) return;
  await execute(await helper(), [command], { timeout: 8_000 });
}

/** Read Spotify itself so a paused Spotify track remains available while another app owns Now Playing. */
export async function loadSpotifyPlayback(
  signal: AbortSignal,
  onUpdate?: (playback: Awaited<ReturnType<typeof loadSystemPlayback>>) => void,
): Promise<Awaited<ReturnType<typeof loadSystemPlayback>>> {
  if (process.platform !== "darwin") throw new WidgetSetupRequired("This local widget currently supports macOS");
  const app = await currentApplication("com.spotify.client");
  if (!app) return null;
  const { stdout } = await execute(
    "/usr/bin/osascript",
    [
      "-l",
      "JavaScript",
      "-e",
      `
    const app = Application("com.spotify.client");
    if (!app.running()) {
      JSON.stringify(null);
    } else {
      const state = app.playerState();
      if (state !== "playing" && state !== "paused") {
        JSON.stringify(null);
      } else {
        const track = app.currentTrack();
        let artworkUrl;
        try { artworkUrl = track.artworkUrl(); } catch (_) {}
        JSON.stringify({ title: track.name(), artist: track.artist(), album: track.album(),
          duration: track.duration() / 1000, elapsedTime: app.playerPosition(),
          playing: state === "playing", artworkUrl });
      }
    }
  `,
    ],
    { signal, timeout: 4_000 },
  );
  signal.throwIfAborted();
  const track = JSON.parse(stdout || "null") as (Metadata & { artworkUrl?: string }) | null;
  if (!track) return null;
  if (typeof track.title !== "string" || typeof track.playing !== "boolean")
    throw new Error("Could not read Spotify playback");
  const metadata = { ...track, bundleIdentifier: "com.spotify.client" };
  const key = JSON.stringify([metadata.bundleIdentifier, metadata.title, metadata.artist, metadata.album]);
  const directArtwork = track.artworkUrl?.startsWith("https://") ? track.artworkUrl : undefined;
  const playback = {
    bundleIdentifier: metadata.bundleIdentifier,
    appName: app.localizedName ?? app.name,
    appPath: app.path,
    media: {
      title: track.title,
      artist: track.artist ?? track.album,
      artwork: directArtwork ?? (lastArtwork?.key === key ? lastArtwork.source : undefined),
      duration: Number.isFinite(track.duration) && track.duration! > 0 ? track.duration : undefined,
      position: Number.isFinite(track.elapsedTime) ? Math.max(0, track.elapsedTime!) : 0,
      observedAt: Date.now(),
      isPlaying: track.playing,
    },
  };
  // A slow fallback artwork search must not delay displaying play/pause changes.
  onUpdate?.(playback);
  if (directArtwork) return playback;
  const artwork = await resolveArtwork(metadata, signal);
  return artwork === playback.media.artwork ? playback : { ...playback, media: { ...playback.media, artwork } };
}
