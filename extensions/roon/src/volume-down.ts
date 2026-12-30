import { runOnZone } from "./run";
import { stepVolume } from "./volume";

export default () => runOnZone((roon, zone) => stepVolume(roon, zone, -1));
