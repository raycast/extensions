import { LaunchProps, showHUD } from "@raycast/api";
import { rememberCreated } from "./added";
import { claim, release } from "./recent";
import { answerToCreate, logEnd } from "./refusal";
import { createPlaylist, currentSong, isUnanswered, listPlaylists, perform, playlistSongId, songName } from "./sonora";

export default async ({ arguments: { name } }: LaunchProps<{ arguments: Arguments.CreatePlaylist }>) => {
  const title = name.trim();
  let check: (() => Promise<void>) | undefined;
  await perform(async () => {
    if (!title) throw new Error("Enter a name for the playlist");

    const [song, playlists] = await Promise.all([currentSong(), listPlaylists()]);
    const id = playlistSongId(song);
    if (playlists.some((each) => each.owned && each.name.toLowerCase() === title.toLowerCase())) {
      throw new Error(`You already have a playlist called ${title}`);
    }

    // Most likely a second press: a new playlist takes a moment to join the list checked above.
    const creating = `create ${title.toLowerCase()}`;
    if (!claim(creating)) throw new Error(`Already creating ${title}. If it doesn't appear, try again in 30 seconds`);

    const start = logEnd();
    try {
      await createPlaylist(title, id);
    } catch (error) {
      // Without an answer, it may have been created.
      if (!isUnanswered(error)) release(creating);
      throw error;
    }

    // Sonora only answers that it has started, so the message doesn't wait for the service either.
    check = async () => {
      const answer = start === undefined ? "unknown" : await answerToCreate(start);
      if (answer === "refused") {
        release(creating);
        await showHUD(`⚠️ ${title} wasn't created`);
      } else if (answer === "unclear") {
        await showHUD(`⚠️ ${title} may be missing or empty. Check it in Sonora`);
      } else if (answer === "accepted" || song.provider !== "apple") {
        rememberCreated(title, { ...song.track, id });
      }
    };
    return `Creating ${title} with ${songName(song)}`;
  });
  await check?.();
};
