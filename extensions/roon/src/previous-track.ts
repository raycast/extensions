import { control } from "./playback";
import { runOnZone } from "./run";

export default () => runOnZone((roon, zone) => control(roon, zone, "previous"));
