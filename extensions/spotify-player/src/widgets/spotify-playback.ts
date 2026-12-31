import { getApplications, type Application, type Widget } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

/** The widget can't run here; the card shows the message instead of an error. */
export class WidgetSetupRequired extends Error {}

export type SpotifyPlayback = {
  appName: string;
  appPath: string;
  album?: string;
  media: NonNullable<Widget.Media.Props["media"]>;
};

type SpotifyTrack = {
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
  elapsedTime?: number;
  playing: boolean;
  artworkUrl?: string;
};

// Reads Spotify itself, so a paused track stays on the card while another app is playing.
const readCurrentTrack = `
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
`;

let spotifyApp: { app?: Application; fetchedAt: number } | undefined;

async function findSpotifyApp() {
  // The card checks playback every few seconds, so don't list every installed app each time.
  if (!spotifyApp || Date.now() - spotifyApp.fetchedAt > 60_000) {
    const app = (await getApplications()).find((app) => app.bundleId === "com.spotify.client");
    spotifyApp = { app, fetchedAt: Date.now() };
  }
  return spotifyApp.app;
}

export async function loadSpotifyPlayback(): Promise<SpotifyPlayback | null> {
  if (process.platform !== "darwin") throw new WidgetSetupRequired("This local widget currently supports macOS");
  const app = await findSpotifyApp();
  if (!app) return null;
  const output = await runAppleScript(readCurrentTrack, { language: "JavaScript", timeout: 4_000 });
  const track = JSON.parse(output || "null") as SpotifyTrack | null;
  if (!track) return null;
  if (typeof track.title !== "string" || typeof track.playing !== "boolean")
    throw new Error("Could not read Spotify playback");
  return {
    appName: app.localizedName ?? app.name,
    appPath: app.path,
    album: track.album,
    media: {
      title: track.title,
      artist: track.artist ?? track.album,
      artwork: track.artworkUrl?.startsWith("https://") ? track.artworkUrl : undefined,
      duration: Number.isFinite(track.duration) && track.duration! > 0 ? track.duration : undefined,
      position: Number.isFinite(track.elapsedTime) ? Math.max(0, track.elapsedTime!) : 0,
      observedAt: Date.now(),
      isPlaying: track.playing,
    },
  };
}

/** Looks up artwork in the iTunes catalog for tracks Spotify has none for, such as local files. */
export async function findCatalogArtwork(title: string, artist?: string, album?: string) {
  if (!artist) return;
  const query = new URLSearchParams({ term: `${artist} ${title}`, entity: "song", limit: "10" });
  const response = await fetch(`https://itunes.apple.com/search?${query}`, { signal: AbortSignal.timeout(4_000) });
  if (!response.ok) return;
  const body = (await response.json()) as {
    results?: { artistName?: string; trackName?: string; collectionName?: string; artworkUrl100?: string }[];
  };
  const normalize = (value?: string) => value?.normalize("NFKC").toLocaleLowerCase().trim();
  // Don't replace missing artwork with the first, potentially unrelated search result.
  const match = body.results?.find(
    (result) =>
      normalize(result.artistName) === normalize(artist) &&
      normalize(result.trackName) === normalize(title) &&
      (!album || normalize(result.collectionName) === normalize(album)),
  );
  return match?.artworkUrl100?.replace(/100x100[^/]*\.(jpg|png)$/, "600x600bb.$1");
}
