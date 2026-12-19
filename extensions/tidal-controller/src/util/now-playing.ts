import { runAppleScript } from "@raycast/utils";

const TIDAL_BUNDLE_ID = "com.tidal.desktop";

export type Playback = {
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
  position: number;
  observedAt: number;
  isPlaying: boolean;
};

// MediaRemote command ids
export const Command = { toggle: 2, next: 4, previous: 5 } as const;

// macOS only answers now-playing requests from Apple-signed processes, so this has to run inside osascript.
// MediaRemote is a private framework: if the widget breaks after a macOS update, look here first.
// Commands go to whichever app is now playing, hence the bundle id check before sending one.
const SCRIPT = `
function run(argv) {
  ObjC.import("Foundation");
  $.NSBundle.bundleWithPath("/System/Library/PrivateFrameworks/MediaRemote.framework/").load;
  const request = $.NSClassFromString("MRNowPlayingRequest");
  const path = request.localNowPlayingPlayerPath;
  if (path.isNil() || path.client.isNil()) return "null";
  if (ObjC.unwrap(path.client.bundleIdentifier) !== "${TIDAL_BUNDLE_ID}") return "null";

  if (argv[0]) {
    ObjC.bindFunction("MRMediaRemoteSendCommand", ["bool", ["int", "id"]]);
    return JSON.stringify($.MRMediaRemoteSendCommand(Number(argv[0]), $()));
  }

  const item = request.localNowPlayingItem;
  if (item.isNil() || item.nowPlayingInfo.isNil()) return "null";
  const get = (key) => {
    const value = item.nowPlayingInfo.objectForKey("kMRMediaRemoteNowPlayingInfo" + key);
    return value.isNil() ? undefined : ObjC.unwrap(value);
  };
  const title = get("Title");
  if (!title) return "null";

  const isPlaying = Boolean(request.localIsPlaying);
  const now = Date.now();
  const timestamp = get("Timestamp");
  const elapsed = get("ElapsedTime") || 0;
  const duration = get("Duration");
  const position = isPlaying && timestamp ? elapsed + (now - timestamp.getTime()) / 1000 : elapsed;
  return JSON.stringify({
    title, artist: get("Artist"), album: get("Album"), duration, isPlaying,
    position: Math.max(0, duration ? Math.min(position, duration) : position),
    observedAt: now,
  });
}`;

async function run<T>(args: string[] = []): Promise<T> {
  return JSON.parse(await runAppleScript(SCRIPT, args, { language: "JavaScript" }));
}

/** Returns null when TIDAL isn't the app that's playing. */
export const getPlayback = () => run<Playback | null>();

/** Returns false when TIDAL isn't the app that's playing. */
export const sendCommand = async (command: number) => (await run<boolean | null>([String(command)])) === true;

type Album = { artistName: string; collectionName: string; artworkUrl100: string };

/** TIDAL's artwork isn't exposed to other apps, so look the album up in Apple's public catalog. */
export async function findArtwork(artist?: string, album?: string): Promise<string | null> {
  if (!artist || !album) return null;
  const query = new URLSearchParams({ term: `${artist} ${album}`, entity: "album", limit: "10" });
  const response = await fetch(`https://itunes.apple.com/search?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Artwork lookup failed: ${response.status}`);
  const { results } = (await response.json()) as { results: Album[] };

  // No cover beats a wrong cover: the artist must match, and the album names must match once an edition suffix
  // is dropped ("Demon Days" / "Demon Days (Deluxe)"). A plain prefix check would pair "Love Songs" with "Love".
  const baseName = (name: string) =>
    name
      .toLowerCase()
      .replace(/\s*[([].*$/, "")
      .replace(/\s+[-–]\s+.*$/, "")
      .trim();
  const wanted = album.toLowerCase();
  const wantedBase = baseName(album);
  const mine = artist.toLowerCase();
  const sameArtist = results.filter((r) => {
    const theirs = r.artistName.toLowerCase(); // either side may list extra featured artists
    return mine.includes(theirs) || theirs.includes(mine);
  });
  const match =
    sameArtist.find((r) => r.collectionName.toLowerCase() === wanted) ??
    sameArtist.find((r) => wantedBase !== "" && baseName(r.collectionName) === wantedBase);
  return match?.artworkUrl100?.replace("100x100bb", "600x600bb") ?? null;
}
