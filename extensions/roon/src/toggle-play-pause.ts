import { runOnZone } from "./run";
import { canPlay, isPlaying } from "./view";

export default () =>
  runOnZone(async (roon, zone) => {
    if (!canPlay(zone)) throw new Error(`Nothing to play in ${zone.display_name}`);
    await roon.control(zone, "playpause");
    return isPlaying(zone) ? "Paused" : "Playing";
  });
