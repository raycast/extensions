import type { Roon } from "./roon";
import { canPlay, isPlaying, type Zone } from "./view.ts";

// Returns what has been done. Asking for the state that a zone is in already changes nothing.
export async function control(
  roon: Pick<Roon, "control">,
  zone: Zone,
  command: "play" | "pause" | "next" | "previous",
): Promise<string> {
  if (command === "next" || command === "previous") {
    // Live radio, for example, has none.
    if (zone[`is_${command}_allowed`] === false) throw new Error(`There is no ${command} track`);
    await roon.control(zone, command);
    return command === "next" ? "Next Track" : "Previous Track";
  }
  const isOn = isPlaying(zone);
  if (isOn === (command === "play")) return isOn ? "Already playing" : "Nothing was playing";
  if (!canPlay(zone)) throw new Error(`Nothing to play in ${zone.display_name}`);
  // Not "playpause", which does the opposite when somebody else was faster. Live radio cannot be paused, only stopped.
  const pause = zone.is_pause_allowed === false ? "stop" : "pause";
  await roon.control(zone, isOn ? pause : "play");
  return isOn ? "Paused" : "Playing";
}
