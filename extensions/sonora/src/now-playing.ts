import { environment, launchCommand, LaunchType } from "@raycast/api";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { targetName } from "./skip";
import { ask, Current, Queue, showBesideName, showError, songName } from "./sonora";

/** Shows the song next to the command's name in Raycast. */
async function showSong() {
  const current = await ask<Current | null>("current");
  const paused = current?.state === "paused" || current?.state === "idle";
  await showBesideName(current ? `${paused ? "⏸ " : ""}${songName(current)}` : undefined);
  return current;
}

/** What the other commands show next to their names. */
async function othersNow(current: Current | null): Promise<Record<string, unknown>> {
  const [queue, mute] = await Promise.all([ask<Queue>("queue"), ask<boolean>("mute")]);
  return {
    "next-track": await targetName("next", queue),
    "previous-track": await targetName("previous", queue),
    "toggle-like": current?.liked,
    "toggle-shuffle": current?.shuffle,
    "toggle-mute": mute,
    volume: current?.volume,
  };
}

const OTHERS = ["next-track", "previous-track", "toggle-like", "toggle-shuffle", "toggle-mute", "volume"];

/**
 * Refreshes the other commands whose text is out of date. Starting a command costs Raycast far more than asking Sonora,
 * so this one asks for all of them, instead of each starting every few seconds to find that nothing changed.
 */
async function refreshOthers(now: Record<string, unknown>) {
  const file = join(environment.supportPath, "shown.json");
  let shown: Record<string, unknown> = {};
  try {
    shown = { ...JSON.parse(readFileSync(file, "utf8")) };
  } catch {
    // The first time.
  }
  const changed = OTHERS.filter((name) => now[name] !== shown[name]);
  if (!changed.length) return;
  // Before starting them: if this can't be saved, they'd all start every time.
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileSync(file, JSON.stringify(now));
  // It fails for a command that is disabled.
  await Promise.all(changed.map((name) => launchCommand({ name, type: LaunchType.Background }).catch(() => {})));
}

export default async function NowPlaying() {
  if (environment.launchType === LaunchType.Background) {
    // Sonora may be closed, which isn't worth a message here. The others then only have their text to clear.
    const now = showSong().then(othersNow, () => showBesideName().then(() => ({})));
    // If Sonora stops answering halfway, the next refresh is soon enough.
    await now.then(refreshOthers).catch(() => {});
    return;
  }
  try {
    await showSong();
    // The queue opens on the current song, with its album art.
    await launchCommand({ name: "queue", type: LaunchType.UserInitiated });
  } catch (error) {
    await showBesideName();
    await showError(error);
  }
}
