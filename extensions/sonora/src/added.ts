import { environment } from "@raycast/api";
import { mkdirSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { checkedAt, countIn, hasSong, isSameTrack, savedCopy } from "./playlist-songs";
import { loggedAdds } from "./refusal";
import type { Track } from "./sonora";

/**
 * Sonora only reads a playlist again when its page is opened, or the pointer rests on a link to it. Until then its saved
 * copy lacks the songs added since, and still has the ones removed, whether that takes seconds or weeks. So both are
 * remembered here until a newer copy replaces the one that's wrong about them, however long that is.
 */

/** How much newer, in milliseconds, a copy has to be: the service may take a moment to list a song it accepted. */
const SETTLED_AFTER = 60_000;

type Song = Track & { id: string };

type Added = {
  song: string;
  title: string;
  /** As JSON. */
  artists: string;
  duration: number;
  /** Just before it was sent. */
  at: number;
  /** 0 when the song may not be in the playlist after all. */
  sure: number;
};

/** What a playlist that was just created is remembered as, since Sonora doesn't tell its id. */
const created = (name: string) => `new ${name.toLowerCase()}`;

/** Lets one run at a time read and change what's remembered. */
function change<T>(work: (memory: DatabaseSync) => T) {
  // Much faster than an import.
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  mkdirSync(environment.supportPath, { recursive: true });
  const memory = new DatabaseSync(join(environment.supportPath, "added.sqlite"), { timeout: 5_000 });
  try {
    memory.exec("BEGIN IMMEDIATE");
    memory.exec(
      `CREATE TABLE IF NOT EXISTS added (playlist TEXT, song TEXT, title TEXT, artists TEXT, duration REAL, at INTEGER,
      sure INTEGER, PRIMARY KEY (playlist, song))`,
    );
    memory.exec(
      "CREATE TABLE IF NOT EXISTS removed (playlist TEXT, song TEXT, at INTEGER, PRIMARY KEY (playlist, song))",
    );
    const result = work(memory);
    memory.exec("COMMIT");
    return result;
  } finally {
    // Undoes whatever wasn't committed.
    memory.close();
  }
}

function insert(memory: DatabaseSync, playlist: string, { id, title, artists, duration }: Song) {
  memory
    .prepare("INSERT OR REPLACE INTO added VALUES (?, ?, ?, ?, ?, ?, 1)")
    .run(playlist, id, title, JSON.stringify(artists), duration, Date.now());
}

function songsOf(memory: DatabaseSync, playlist: string) {
  return memory.prepare("SELECT * FROM added WHERE playlist = ?").all(playlist) as unknown as Added[];
}

/** The ids of the songs that were removed since a copy was saved. */
function removedSince(memory: DatabaseSync, playlist: string, savedAt: number) {
  memory.prepare("DELETE FROM removed WHERE playlist = ? AND at <= ?").run(playlist, savedAt - SETTLED_AFTER);
  const removed = memory.prepare("SELECT song FROM removed WHERE playlist = ?").all(playlist) as { song: string }[];
  return removed.map(({ song }) => song);
}

const isSame = (added: Added, song: Song) =>
  isSameTrack({ ...added, id: added.song, artists: JSON.parse(added.artists) as string[] }, song);

type Copy = NonNullable<ReturnType<typeof savedCopy>>;

/** Whether Sonora may have added a song itself, from its own window, since it saved its copy. Only known for Apple Music. */
function hasOthers(provider: string | null, playlistId: string, copy: Copy, ours: Added[]) {
  if (provider !== "apple") return false;
  const { since, times } = loggedAdds(playlistId, copy.savedAt);
  // What the log no longer has, Sonora has to have checked.
  if (!(since <= copy.savedAt) && !(since <= (checkedAt(provider, playlistId, copy.bytes) ?? NaN))) return true;
  const unmatched = ours.map(({ at }) => at);
  return times.some((time) => {
    // The log only has whole seconds.
    const match = unmatched.findIndex((at) => at < time + 1_000 && time < at + SETTLED_AFTER);
    if (match < 0) return true;
    unmatched.splice(match, 1);
    return false;
  });
}

type Answer = "present" | "unsure" | "missing";

function find(memory: DatabaseSync, provider: string | null, playlist: { id: string; name: string }, song: Song) {
  const copy = savedCopy(provider, playlist.id);
  const savedAt = copy?.savedAt;
  const removed = copy ? removedSince(memory, playlist.id, copy.savedAt) : [];
  if (copy && hasSong(copy.bytes, song, removed)) return "present";

  const added = songsOf(memory, playlist.id);
  // Sonora offers to undo a removal, so a song that only the copy still has may be in there.
  let answer: Answer = copy && removed.length && hasSong(copy.bytes, song) ? "unsure" : "missing";
  for (const each of added.filter((each) => isSame(each, song))) {
    if (savedAt !== undefined && savedAt >= each.at + SETTLED_AFTER) {
      // Sonora has read the playlist since, and the song is gone.
      memory.prepare("DELETE FROM added WHERE playlist = ? AND song = ?").run(playlist.id, each.song);
      continue;
    }
    // A copy from right after it was added may be too early to show it, or show that it was removed again.
    const isRecent = Math.abs(Date.now() - each.at) < SETTLED_AFTER;
    if (each.sure && (isRecent || savedAt === undefined || savedAt < each.at)) return "present";
    answer = "unsure";
  }
  if (answer === "unsure") return answer;
  if (copy === null && songsOf(memory, created(playlist.name)).some((each) => isSame(each, song))) {
    return "present";
  }
  return !copy || hasOthers(provider, playlist.id, copy, added) ? "unsure" : "missing";
}

/**
 * Remembers the song as added, unless the playlist has it or that can't be told. `isConfirmed` adds it in the last case.
 * Of several runs at the same time, only one gets "missing".
 */
export function claimAdd(
  provider: string | null,
  playlist: { id: string; name: string },
  song: Song,
  isConfirmed = false,
): Answer {
  return change((memory) => {
    const answer = find(memory, provider, playlist, song);
    if (answer === "present" || (answer === "unsure" && !isConfirmed)) return answer;
    insert(memory, playlist.id, song);
    return "missing";
  });
}

/** How many times the playlist has exactly this song. Nothing if that can't be told. */
export function countCopies(provider: string | null, playlistId: string, songId: string): number | undefined {
  try {
    return change((memory) => {
      const copy = savedCopy(provider, playlistId);
      if (!copy || removedSince(memory, playlistId, copy.savedAt).includes(songId)) return undefined;
      const count = countIn(copy.bytes, songId);
      if (count > 1) return count;
      const added = songsOf(memory, playlistId);
      if (hasOthers(provider, playlistId, copy, added)) return undefined;
      const isAddedSince = added.some(({ song, at }) => song === songId && at > copy.savedAt);
      // Once in the copy or once added since. With neither, the copy is wrong about it.
      return (count === 1) !== isAddedSince ? 1 : undefined;
    });
  } catch {
    return undefined;
  }
}

/** For when remembering isn't worth failing over. */
function attempt(work: (memory: DatabaseSync) => void) {
  try {
    change(work);
  } catch {
    // The next run asks when it can't tell.
  }
}

/** The song wasn't added after all. */
export function forgetAdd(playlistId: string, songId: string) {
  attempt((memory) => memory.prepare("DELETE FROM added WHERE playlist = ? AND song = ?").run(playlistId, songId));
}

/** The song may not be in the playlist, so adding it again takes a second run. */
export function doubtAdd(playlistId: string, songId: string) {
  attempt((memory) =>
    memory.prepare("UPDATE added SET sure = 0 WHERE playlist = ? AND song = ?").run(playlistId, songId),
  );
}

/** The song was removed, or may have been, so neither Sonora's copy nor what's remembered can be trusted about it. */
export function rememberRemoved(playlistId: string, songId: string) {
  attempt((memory) => {
    memory.prepare("INSERT OR REPLACE INTO removed VALUES (?, ?, ?)").run(playlistId, songId, Date.now());
    memory.prepare("UPDATE added SET sure = 0 WHERE playlist = ? AND song = ?").run(playlistId, songId);
  });
}

/** Remembers the song a new playlist starts with. */
export function rememberCreated(name: string, song: Song) {
  attempt((memory) => {
    memory.prepare("DELETE FROM added WHERE playlist = ?").run(created(name));
    insert(memory, created(name), song);
  });
}
