import { getPlaybackState } from "../api/getPlaybackState";
import { pause } from "../api/pause";
import { play } from "../api/play";

async function sendPlaying(playing: boolean) {
  try {
    await (playing ? play() : pause());
  } catch (err) {
    // Spotify rejects the command if playback is already in that state, e.g. after a change on another device.
    const state = await getPlaybackState().catch(() => undefined);
    if (state?.is_playing !== playing) throw err;
  }
}

// Play can take longer than Pause to send its command, for example while it looks up devices, so a quick Play then
// Pause could reach Spotify in the wrong order. Each command waits for the previous one, so they're sent in the order
// they were pressed.
let previousCommand = Promise.resolve();

export function setPlaying(playing: boolean) {
  const command = previousCommand.then(() => sendPlaying(playing));
  previousCommand = command.catch(() => undefined);
  return command;
}
