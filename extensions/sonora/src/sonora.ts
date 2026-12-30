import { execFile } from "node:child_process";
import {
  getPreferenceValues,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
  PopToRootType,
  showHUD,
  updateCommandMetadata,
} from "@raycast/api";
import { claimAdd, doubtAdd, forgetAdd, rememberRemoved } from "./added";
import { askDirectly, change, sendDirectly } from "./direct";
import { appAt, commandLineOf } from "./platform";
import { collaborativePlaylists } from "./playlist-songs";
import { claim, isConfirmed, release } from "./recent";
import { answerToAdd, logEnd } from "./refusal";

export type Track = {
  id: string | null;
  title: string;
  artists: string[];
  album: string;
  /** The address of the album art. */
  cover: string | null;
  /** In seconds. */
  duration: number;
};

export type Current = {
  state: "playing" | "paused" | "loading" | "idle";
  track: Track;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  volume: number;
  liked: boolean | null;
  provider: string | null;
  /** Where the song was played from. */
  origin: { kind: string; id: string; name: string | null } | null;
};

export type Playlist = { id: string; name: string; public: boolean; owned: boolean };

export type Service = {
  slug: string;
  /** Whether Sonora has an account for it. */
  stored: boolean;
  current: boolean;
};

export type QueueEntry = {
  track: Track;
  /** Part of what's playing, added by hand, or suggested by Sonora once the rest has played. */
  kind: "context" | "queued" | "suggested";
  /** What edits name the entry by. Missing while another device is playing. */
  uid: string | null;
};

/** The most songs Sonora lists before, and after, the current one. */
export const QUEUE_LIMIT = 100;

export type Queue = {
  /** In play order, so the last one played is at the end. */
  previous: QueueEntry[];
  current: QueueEntry | null;
  /** In play order, at most 100. */
  upcoming: QueueEntry[];
};

export type Hit = {
  kind: "song" | "album" | "artist" | "playlist";
  id: string;
  title: string;
  /** The artists, or a playlist's owner. Empty for an artist. */
  by: string;
  /** In seconds, for a song. */
  duration: number | null;
  link: string;
};

/** How many playlists to look up before letting the view do something else. */
const AT_ONCE = 10;

/** Exit code of the `sonora` command when the app isn't open. */
const NOT_RUNNING = 3;

class SonoraError extends Error {
  constructor(
    message: string,
    /** "unknown" when Sonora may have done it anyway. */
    readonly kind: "not-running" | "not-found" | "refused" | "unknown",
  ) {
    super(message);
  }
}

/** Whether a change that failed may have been made anyway, since Sonora didn't answer. */
export const isUnanswered = (error: unknown) => !(error instanceof SonoraError) || error.kind === "unknown";

function appPath() {
  return appAt(getPreferenceValues<Preferences>().sonoraApp);
}

/** Runs Sonora's own command line, which talks to the running app over a local socket. */
function run(args: string[], options: { signal?: AbortSignal; timeout?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(commandLineOf(appPath()), args, { timeout: 15_000, ...options }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      if (error.code === "ENOENT") return reject(new SonoraError("Sonora isn't installed there", "not-found"));
      if (error.code === NOT_RUNNING) return reject(new SonoraError("Sonora isn't running", "not-running"));
      const reason = error.killed ? "Sonora took too long to answer" : stderr.trim().replace(/^sonora: /, "");
      const message = reason || "Sonora refused the command";
      const isUnanswered = error.killed || message.includes("did not answer");
      reject(new SonoraError(message[0].toUpperCase() + message.slice(1), isUnanswered ? "unknown" : "refused"));
    });
  });
}

/** For commands that only answer with success or failure. */
export async function send(...args: string[]): Promise<void> {
  if (!(await sendDirectly(change(args)))) await run(args);
}

/** For commands that answer with a value. */
export async function ask<T>(...args: string[]): Promise<T> {
  const answer = await askDirectly(args);
  return (answer ? answer.value : JSON.parse(await run(["--json", ...args]))) as T;
}

export async function currentSong(): Promise<Current> {
  const current = await ask<Current | null>("current");
  if (!current) throw new SonoraError("Nothing is playing", "refused");
  return current;
}

/** Answers once the service has signed in, which can take a while. */
export async function switchService(slug: string) {
  await run(["provider", "--", slug], { timeout: 60_000 });
}

export async function search(text: string, signal: AbortSignal): Promise<Hit[]> {
  // "--" keeps a search like "-1" from being read as an option.
  return JSON.parse(await run(["--json", "search", "-n", "100", "--", text], { signal })) as Hit[];
}

export function listPlaylists() {
  return ask<Playlist[]>("playlist", "list");
}

/**
 * The playlists whose songs you can change: your own, then those others let you add to. Sonora takes changes to the rest
 * too, but reports success before the service refuses them. Finding which ones are shared takes a while in a large
 * library, so `showOwn` gets your own first.
 */
export async function editablePlaylists(showOwn: (own: Playlist[]) => void) {
  const [playlists, service] = await Promise.all([listPlaylists(), ask<string | null>("provider")]);
  const editable = playlists.filter(({ owned }) => owned);
  const others = playlists.filter(({ owned }) => !owned);
  if (!service || !others.length) return editable;

  showOwn([...editable]);
  for (let next = 0; next < others.length; next += AT_ONCE) {
    // Lets the list appear, and react to keys, in between.
    await new Promise(setImmediate);
    const some = others.slice(next, next + AT_ONCE);
    const shared = collaborativePlaylists(
      service,
      some.map(({ id }) => id),
    );
    editable.push(...some.filter(({ id }) => shared.has(id)));
  }
  return editable;
}

/** Whether you can change the playlist's songs. */
export async function isEditable(playlist: Playlist) {
  if (playlist.owned) return true;
  const service = await ask<string | null>("provider");
  return service !== null && collaborativePlaylists(service, [playlist.id]).size > 0;
}

/** 192 as "3:12", 3723 as "1:02:03". */
export function clock(seconds: number) {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  if (!parts[0]) parts.shift();
  return parts.map((part, index) => (index ? String(part).padStart(2, "0") : part)).join(":");
}

/** Opens a song, album, artist or playlist page in the app. */
export function openInSonora(link: string) {
  return open(`sonora://open?url=${encodeURIComponent(link)}`);
}

export function songName({ track }: { track: Track }) {
  return track.artists.length ? `${track.title} – ${track.artists.join(", ")}` : track.title;
}

/** The id to put in a playlist. Radio stations have one too, but it isn't a song. */
export function playlistSongId({ track: { id } }: Current) {
  if (!id || id.startsWith("station:")) throw new SonoraError("This song can't be added to a playlist", "refused");
  return id;
}

/** Whether a song is a file from the music folder instead of the service's. */
export const isFile = (songId: string) => songId.startsWith("local:");

/** Whether a playlist is kept on this computer instead of by the service. */
export const isLocal = (playlist: Playlist) => playlist.id.startsWith("local-playlist:");

/**
 * Whether the playlist can hold the song: files only go with files, and the service's songs with its own. Sonora
 * reports success for the rest too.
 */
export function canHold(playlist: Playlist, song: Current) {
  return isLocal(playlist) === isFile(playlistSongId(song));
}

/** Creates a playlist with one song in it, kept with the song: on this computer for your own files. */
export async function createPlaylist(name: string, songId: string) {
  const local = isFile(songId);
  if (await sendDirectly({ playlists: { create: { name, tracks: [songId], local } } })) return;
  // "--" keeps a name that starts with a dash from being read as an option.
  await run(["playlist", "create", ...(local ? ["--local"] : []), `--tracks=${songId}`, "--", name]);
}

/** What adding a song is remembered as. */
const addTo = (playlist: Playlist, songId: string) => `add ${playlist.id} ${songId}`;

/** What removing a song is remembered as. */
export const removeOf = (playlist: Playlist, songId: string) => `remove ${playlist.id} ${songId}`;

/** A song that was sent to a playlist, and where Sonora's log ended before that, if there is one. */
export type Sent = { playlist: Playlist; song: Current; start: number | undefined };

/** Sends the song to the playlist, unless it's already there or that needs confirming. */
async function sendToPlaylist(playlist: Playlist, song: Current): Promise<Sent | "present" | "unsure"> {
  const id = playlistSongId(song);
  if (!canHold(playlist, song)) {
    const reason = isFile(id) ? "Your own files can't go in" : "Only your own files can go in";
    throw new SonoraError(`${reason} ${playlist.name}`, "refused");
  }
  const place = placeFor(playlist, song, id);
  if (place !== "missing") return place;
  const start = logEnd();
  try {
    await send("playlist", "add", playlist.id, id);
    release(removeOf(playlist, id));
  } catch (error) {
    if (isUnanswered(error)) doubtAdd(playlist.id, id);
    else forgetAdded(playlist, id);
    throw error;
  }
  return { playlist, song, start };
}

/** Whether the playlist has the song, which Sonora would add again. If it's "missing", it's remembered as added. */
function placeFor(playlist: Playlist, song: Current, id: string) {
  const adding = addTo(playlist, id);
  // Sonora never adds a file twice to a playlist on this computer.
  if (isLocal(playlist)) return claim(adding) ? "missing" : "present";

  const track = { ...song.track, id };
  try {
    const place = claimAdd(song.provider, playlist, track);
    if (place !== "unsure" || !isConfirmed(`confirm ${adding}`)) return place;
    return claimAdd(song.provider, playlist, track, true);
  } catch {
    // Without anywhere to remember songs, there's no telling.
    if (!isConfirmed(`confirm ${adding}`)) return "unsure";
    return claim(adding) ? "missing" : "present";
  }
}

function forgetAdded(playlist: Playlist, songId: string) {
  release(addTo(playlist, songId));
  if (!isLocal(playlist)) forgetAdd(playlist.id, songId);
}

/** Has Raycast go back to its main search as it closes, so a list isn't still there the next time it opens. */
const GO_BACK = { popToRootType: PopToRootType.Immediate };

/** Warns if the service turns the song down: Sonora doesn't wait for its answer. */
export async function warnIfRefused({ playlist, song, start }: Sent) {
  if (start === undefined) return;
  const answer = await answerToAdd(playlist.id, start);
  const id = playlistSongId(song);
  // Sonora never adds a file twice to a playlist on this computer, so there it's always fine to try again.
  if (answer === "refused" || (answer === "unclear" && isLocal(playlist))) {
    forgetAdded(playlist, id);
    await showHUD(`⚠️ ${songName(song)} wasn't added to ${playlist.name}`);
  } else if (answer === "unclear") {
    doubtAdd(playlist.id, id);
    await showHUD(`⚠️ ${songName(song)} may not have been added to ${playlist.name}. Open it in Sonora to check`);
  } else if (answer === "unknown" && song.provider === "apple") {
    // Only Apple Music's answer is always logged. For the others, no error in time counts as accepted.
    doubtAdd(playlist.id, id);
  }
}

/** Has another command do that, in the background. False if it's disabled. */
function warnFromBackground(sent: Sent) {
  return launchCommand({ name: "quick-add", type: LaunchType.Background, context: { sent } }).then(
    () => true,
    () => false,
  );
}

/**
 * Adds the song and says so at once, then warns if the service turns it down. From a list, Raycast also goes back to its
 * main search.
 */
export async function addToPlaylist(playlist: Playlist, song: Current, { fromList = false } = {}) {
  let sent: Sent | undefined;
  try {
    const result = await sendToPlaylist(playlist, song);
    if (result === "unsure") {
      // The list stays, to pick the playlist again.
      await showHUD(
        `${song.track.title} may already be in ${playlist.name}. Open it in Sonora to check, or run again to add`,
      );
      return;
    }
    if (result !== "present" && result.start !== undefined) sent = result;
    // Going back ends this command, and the warning with it, so that has to come from elsewhere.
    const canGoBack = fromList && (!sent || (await warnFromBackground(sent)));
    if (canGoBack) sent = undefined;
    await showHUD(
      result === "present"
        ? `${songName(song)} is already in ${playlist.name}`
        : `Sent ${songName(song)} to ${playlist.name}`,
      canGoBack ? GO_BACK : undefined,
    );
  } catch (error) {
    await showError(error);
  }
  if (sent) await warnIfRefused(sent);
}

/** Takes every copy of the song out of the playlist. It stays in the library. */
export async function removeFromPlaylist(playlist: Playlist, song: Current) {
  if (!song.track.id) throw new SonoraError("This song can't be removed from a playlist", "refused");
  try {
    await send("playlist", "remove", playlist.id, song.track.id);
    release(addTo(playlist, song.track.id));
    rememberRemoved(playlist.id, song.track.id);
  } catch (error) {
    if (isUnanswered(error)) rememberRemoved(playlist.id, song.track.id);
    if (error instanceof SonoraError && error.message.startsWith("Nothing found")) {
      throw new SonoraError(`This song isn't in ${playlist.name}`, "refused");
    }
    throw error;
  }
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** What someone can do about an error, if anything. */
export function fixFor(error: unknown) {
  const kind = error instanceof SonoraError ? error.kind : undefined;
  if (kind === "not-running") return { title: "Open Sonora", onAction: () => open(appPath()) };
  if (kind === "not-found") return { title: "Set Sonora's Location", onAction: () => openExtensionPreferences() };
  return undefined;
}

export async function showError(error: unknown) {
  // Only loaded once something fails, so commands don't start slower for it.
  const { showFailureToast } = await import("@raycast/utils");
  await showFailureToast(error, { title: messageOf(error), message: "", primaryAction: fixFor(error) });
}

/**
 * Shows text next to the running command's name in Raycast, or only the extension's name without any. Raycast replaces
 * that name with the text, so it's put back at the end.
 */
export function showBesideName(text?: string) {
  return updateCommandMetadata({ subtitle: text ? `${text} · Sonora` : null });
}

/** The commands that show a song, or something about it, next to their name. */
export const SONG_COMMANDS = ["now-playing", "next-track", "previous-track", "toggle-like"] as const;
export type SongCommand = (typeof SONG_COMMANDS)[number];

/** Updates what these commands show next to their name. It fails for one that is disabled. */
export async function refreshSongs(names: readonly SongCommand[] = SONG_COMMANDS) {
  await Promise.all(names.map((name) => launchCommand({ name, type: LaunchType.Background }).catch(() => {})));
}

/** Like `perform`, for actions that change what's playing. */
export async function performPlayback(action: () => Promise<string>, shownBy?: readonly SongCommand[]) {
  await perform(action);
  await refreshSongs(shownBy);
}

/** Runs a windowless command and shows the message it returns. */
export async function perform(action: () => Promise<string>) {
  try {
    await showHUD(await action());
  } catch (error) {
    await showError(error);
  }
}

/**
 * Like `perform`, for a list that's done after the action: Raycast goes back to its main search. If the action fails, the
 * list stays, to try again. `update` brings what other commands show up to date.
 */
export async function performFromList(action: () => Promise<string>, update?: () => Promise<unknown>) {
  let message: string | undefined;
  try {
    message = await action();
  } catch (error) {
    await showError(error);
  }
  // Going back ends this command, so the update has to come first.
  await update?.();
  if (message !== undefined) await showHUD(message, GO_BACK);
}
