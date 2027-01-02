import type { DatabaseSync } from "node:sqlite";
import { CACHE } from "./platform";
import type { Track } from "./sonora";

const keyOf = (provider: string, playlistId: string) => `${provider}/playlist-pages/${playlistId}`;

/** Reads Sonora's saved playlists. Nothing when there are none to read. */
function query<T>(read: (saved: DatabaseSync) => T) {
  try {
    // Much faster than an import, and without it everything else still works.
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    const saved = new DatabaseSync(CACHE, { readOnly: true, timeout: 500 });
    try {
      return read(saved);
    } finally {
      saved.close();
    }
  } catch {
    return undefined;
  }
}

/** Which of these playlists several people can change. Sonora's command line doesn't mark them. */
export function collaborativePlaylists(provider: string, playlistIds: string[]) {
  const found = query((saved) => {
    // The playlist comes before its songs, so reading the start of each is enough, and much faster.
    const start = saved.prepare("SELECT substr(value, 1, 8000) AS text FROM snapshots WHERE key = ?");
    return playlistIds.filter((id) => {
      const text = start.get(keyOf(provider, id))?.text;
      return typeof text === "string" && /"collaborative":(true|false)/.exec(text)?.[1] === "true";
    });
  });
  return new Set(found);
}

type SavedSong = {
  id: string | null;
  name: string;
  artists: string;
  artist_refs: { name: string }[] | null;
  duration: { secs: number };
};

/**
 * Sonora's saved copy of the playlist, as bytes. Null when there is none, which is until Sonora reads the playlist for the
 * first time, and undefined when it can't be read.
 */
export function savedCopy(provider: string | null, playlistId: string) {
  if (provider === null) return undefined;
  return query((saved) => {
    const find = saved.prepare("SELECT CAST(value AS BLOB) AS bytes, saved_at FROM snapshots WHERE key = ?");
    const row = find.get(keyOf(provider, playlistId)) as { bytes: Uint8Array; saved_at: number } | undefined;
    if (!row) return null;
    const bytes = Buffer.from(row.bytes.buffer, row.bytes.byteOffset, row.bytes.length);
    // Another version of Sonora may save it in another way, which says nothing about its songs.
    return bytes.includes(TRACKS) ? { bytes, savedAt: row.saved_at } : undefined;
  });
}

/**
 * When Sonora last found this copy up to date, in milliseconds. Each time it starts, it checks which playlists changed, by
 * their number of songs and date. Nothing if this one did, or that can't be told.
 */
export function checkedAt(provider: string, playlistId: string, copy: Buffer) {
  const version = /^{"stamp":{"track_count":(\d+),"modified_at":(\d+)}/.exec(copy.toString("latin1", 0, 100));
  if (!version) return undefined;
  return query((saved) => {
    const row = saved.prepare("SELECT value, saved_at FROM snapshots WHERE key = ?").get(`${provider}/playlists`);
    const { rows } = JSON.parse(row?.value as string) as {
      rows: { id: string; track_count: number; modified_at: number }[];
    };
    const now = rows.find(({ id }) => id === playlistId);
    const isSame = now?.track_count === Number(version[1]) && now.modified_at === Number(version[2]);
    // This one is saved in seconds.
    return isSame ? (row?.saved_at as number) * 1_000 : undefined;
  });
}

function songsIn(copy: Buffer) {
  try {
    return (JSON.parse(copy.toString()) as { tracks?: SavedSong[] }).tracks ?? [];
  } catch {
    return [];
  }
}

/** What comes before the songs in a saved copy. */
const TRACKS = '"tracks":[';

/** Matches exactly this text in a pattern. */
const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

/**
 * Whether the copy has the song, not counting the ones with an id in `except`. It can hold thousands, so only those with
 * its id or title are built.
 */
export function hasSong(copy: Buffer, song: Track & { id: string }, except: string[] = []) {
  const isIt = (saved: SavedSong) => isSameSong(saved, song) && !(saved.id && except.includes(saved.id));
  const id = JSON.stringify(song.id);
  const title = JSON.stringify(song.title);
  // One byte per character is the quickest to make and search. It garbles accents, but the same way on both sides.
  const bytes = copy.toString("latin1");
  const isListed = bytes.includes(Buffer.from(`{"id":${id},"name":${title}`).toString("latin1"));
  if (isListed && !except.includes(song.id)) return true;

  // Upper and lower case of accented letters only match in the real text.
  const isPlain = /^[ -~]*$/.test(title);
  const text = isPlain ? bytes : copy.toString();
  const songs = text.indexOf(TRACKS);
  // Another version of Sonora may save songs in another way.
  const isKnownFormat = /^(\]|\{"id":(null|"[^"]*"),"name":)/.test(text.slice(songs + TRACKS.length, songs + 1_000));
  if (!isKnownFormat) return songsIn(copy).some(isIt);

  // Quotes inside a title are escaped, so these only match where a song starts.
  const start = new RegExp(`\\{"id":(?:${literal(id)},|(?:null|"[^"]*"),"name":${literal(title)})`, "giu");
  start.lastIndex = songs;
  try {
    for (let match = start.exec(text); match; match = start.exec(text)) {
      const next = text.indexOf('},{"id":', match.index);
      const found = text.slice(match.index, next < 0 ? text.lastIndexOf("]") : next + 1);
      const saved = isPlain ? Buffer.from(found, "latin1").toString() : found;
      if (isIt(JSON.parse(saved) as SavedSong)) return true;
    }
    return false;
  } catch {
    return songsIn(copy).some(isIt);
  }
}

/** The same, for two songs that aren't from a saved copy. */
export function isSameTrack(one: Pick<Track, "id" | "title" | "artists" | "duration">, other: Track) {
  const { id, title, artists, duration } = one;
  return isSameSong(
    { id, name: title, artists: artists.join(", "), artist_refs: null, duration: { secs: duration } },
    other,
  );
}

/** Also true for the same recording from another album, which has an id of its own. */
function isSameSong(saved: SavedSong, song: Track) {
  if (saved.id === song.id) return true;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const artists = song.artists.join(", ");
  return (
    Boolean(saved.name) &&
    same(saved.name, song.title) &&
    (same(saved.artists ?? "", artists) ||
      same((saved.artist_refs ?? []).map((each) => each.name).join(", "), artists)) &&
    Math.abs(saved.duration?.secs - song.duration) <= 2
  );
}

/** Whether Sonora has saved the playlist for this service. */
export function isKnownPlaylist(provider: string, playlistId: string) {
  const find = "SELECT 1 FROM snapshots WHERE key = ?";
  return query((saved) => saved.prepare(find).get(keyOf(provider, playlistId))) !== undefined;
}

/** How many times the copy has exactly this song. */
export function countIn(copy: Buffer, songId: string) {
  // With its id in there at most once, there's no need to build all the songs.
  const id = JSON.stringify(songId);
  const first = copy.indexOf(id);
  if (first < 0) return 0;
  if (copy.indexOf(id, first + 1) < 0) return 1;
  return songsIn(copy).filter((saved) => saved.id === songId).length;
}
