import { showHUD } from "@raycast/api";
import { countCopies } from "./added";
import { claim, isConfirmed, isRemembered, release } from "./recent";
import {
  Current,
  currentSong,
  isEditable,
  isLocal,
  listPlaylists,
  perform,
  Playlist,
  playlistSongId,
  removeFromPlaylist,
  removeOf,
  songName,
} from "./sonora";

/** Remembered for any removed song. */
const REMOVED = "remove";
/** How long after a removal, in milliseconds, the next one needs a second run. */
const CAREFUL_FOR = 10_000;

/** The song and its playlist, or a message when nothing should be removed now. */
async function choose(): Promise<{ song: Current; playlist: Playlist } | string> {
  const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
  if (song.origin?.kind !== "playlist") throw new Error("This song isn't playing from a playlist");

  const { id } = song.origin;
  const playlist = playlists.find((each) => each.id === id);
  if (!playlist || !(await isEditable(playlist))) throw new Error("You can't remove songs from this playlist");

  const songId = playlistSongId(song);
  const removing = removeOf(playlist, songId);
  const already = `Already removing ${songName(song)} from ${playlist.name}`;
  if (isRemembered(removing)) return already;

  // Sonora never puts a file twice in a playlist on this computer.
  const copies = isLocal(playlist) ? 1 : countCopies(song.provider, id, songId);
  // The song may have changed while the command was run over and over.
  const isSoon = isRemembered(REMOVED, CAREFUL_FOR);
  // Sonora can only remove every copy, so that takes a second run too.
  if ((copies !== 1 || isSoon) && !isConfirmed(`confirm ${removing}`)) {
    if (copies === undefined) {
      return `${song.track.title} may be in ${playlist.name} more than once. Run again to remove every copy`;
    }
    if (copies > 1) return `${song.track.title} is in ${playlist.name} ${copies} times. Run again to remove them all`;
    return `You just removed a song. Run again to remove ${song.track.title} too`;
  }
  return claim(removing) ? { song, playlist } : already;
}

export default async function RemoveFromPlaylist() {
  let removal: Promise<unknown> | undefined;
  await perform(async () => {
    const chosen = await choose();
    if (typeof chosen === "string") return chosen;

    const { song, playlist } = chosen;
    release(REMOVED);
    claim(REMOVED);
    // Sonora reads the whole playlist first, which takes seconds. Raycast would stay open until then, and every press
    // of Return would run this again, so the message comes right away.
    removal = removeFromPlaylist(playlist, song).then(
      () => undefined,
      (error) => {
        release(removeOf(playlist, playlistSongId(song)));
        release(REMOVED);
        return error;
      },
    );
    return `Removing ${songName(song)} from ${playlist.name}`;
  });
  const error = await removal;
  if (error) await showHUD(`⚠️ Not removed: ${error instanceof Error ? error.message : error}`);
}
