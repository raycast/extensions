import { control } from "./playback";
import { runOnZone } from "./run";
import { isPlaying } from "./view";

export default () => runOnZone((roon, zone) => control(roon, zone, isPlaying(zone) ? "pause" : "play"));
