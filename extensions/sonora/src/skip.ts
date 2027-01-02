import { environment, LaunchType } from "@raycast/api";
import { ask, Current, performPlayback, Queue, QUEUE_LIMIT, send, showBesideName, songName } from "./sonora";

/** The name of the song a skip would play. */
export async function targetName(direction: "next" | "previous", queue: Queue) {
  const target = direction === "next" ? (queue.upcoming[0] ?? (await startOver(queue))) : queue.previous.at(-1);
  return target && songName(target);
}

/** Shows that name next to the command's. */
async function showTarget(direction: "next" | "previous") {
  await showBesideName(await targetName(direction, await ask<Queue>("queue")));
}

/** The song that follows the last one when the whole queue repeats. */
async function startOver({ previous, current }: Queue) {
  // Sonora only lists the latest songs played, so with that many the first one may be missing.
  if (!current?.uid || previous.length >= QUEUE_LIMIT) return undefined;
  const repeat = await ask<Current["repeat"]>("repeat");
  // Shuffled too: that only reorders the songs after the first.
  return repeat === "all" ? (previous[0] ?? current) : undefined;
}

/**
 * The songs around the current one, to tell whether a skip goes anywhere: Sonora reports success either way. Nothing if
 * they can't be read, or if another device is playing, since its queue may be incomplete. The skip then just goes ahead.
 */
async function around() {
  const queue = await ask<Queue>("queue").catch(() => undefined);
  return queue?.current?.uid === null ? undefined : queue;
}

export async function nextSong() {
  const queue = await around();
  if (queue && !queue.upcoming.length) {
    const hasSongs = queue.current || queue.previous.length;
    if (!hasSongs) throw new Error("Nothing is playing");
    const repeat = await ask<Current["repeat"]>("repeat").catch(() => undefined);
    if (repeat === "off" || repeat === "one") throw new Error("This is the last song in the queue");
  }
  await send("next");
  return "Next song";
}

async function previousSong() {
  const queue = await around();
  // Internet radio goes from the first station to the last one.
  if (queue && !queue.previous.length && !queue.current?.track.id?.startsWith("station:")) {
    if (!queue.current) throw new Error("Nothing is playing");
    await send("seek", "0:00");
    return "Back to the start: this is the first song";
  }
  // More than 3 seconds into a song, Sonora's "prev" restarts it instead of going back.
  await send("seek", "0:00");
  await send("prev");
  return "Previous song";
}

/** Skips to another song, or in the background only shows which one that would be. */
export async function skip(direction: "next" | "previous") {
  const show = () => showTarget(direction).catch(() => showBesideName());
  // A refresh must never skip.
  if (environment.launchType === LaunchType.Background) return show();

  await performPlayback(direction === "next" ? nextSong : previousSong, [
    "now-playing",
    direction === "next" ? "previous-track" : "next-track",
    "toggle-like",
  ]);
  await show();
}
