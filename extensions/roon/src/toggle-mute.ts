import { runOnZone } from "./run";
import { toggleMute } from "./volume";

export default () => runOnZone(toggleMute);
