import { LinkingError } from "../link";

export type SongMetadata = {
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  trackNumber?: number;
  discNumber?: number;
};

type CatalogSong = {
  kind: string;
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName: string;
  trackTimeMillis: number;
  trackNumber?: number;
  discNumber?: number;
};

function normalized(value: string) {
  return value.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
}

// Only the title and artist leave the Mac. Never pick the first or most popular result.
export async function lookupSong(track: SongMetadata): Promise<string | undefined> {
  const { title, artist, album, duration, trackNumber, discNumber } = track;
  if (!title.trim() || !artist.trim() || !album?.trim() || !duration || !Number.isFinite(duration) || duration <= 0)
    return;
  const country = new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region || "US";
  const url = new URL("https://itunes.apple.com/search");
  url.search = new URLSearchParams({
    term: title + " " + artist,
    country,
    media: "music",
    entity: "song",
    limit: "50",
  }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) throw new Error();
    const { results } = (await response.json()) as { results: CatalogSong[] };
    const ids = new Set<number>();
    for (const song of results) {
      if (song.kind !== "song" || !Number.isSafeInteger(song.trackId) || song.trackId <= 0) continue;
      if (normalized(song.trackName) !== normalized(title) || normalized(song.artistName) !== normalized(artist))
        continue;
      if (normalized(song.collectionName) !== normalized(album)) continue;
      // Music may round the track duration to whole seconds.
      if (!Number.isFinite(song.trackTimeMillis) || Math.abs(song.trackTimeMillis - duration * 1000) > 1000) continue;
      if (trackNumber && trackNumber !== song.trackNumber) continue;
      if (discNumber && discNumber !== song.discNumber) continue;
      ids.add(song.trackId);
    }
    if (ids.size === 1) return `https://music.apple.com/${country.toLowerCase()}/song/${[...ids][0]}`;
  } catch {
    throw new LinkingError("Apple Music lookup failed. Use Share > Copy Link in Music.");
  }
}
