import type { LaunchProps } from "@raycast/api";
import { runOnZone } from "./run";
import { setVolume } from "./volume";

export default ({ arguments: { level } }: LaunchProps<{ arguments: Arguments.SetVolume }>) =>
  runOnZone((roon, zone) => setVolume(roon, zone, level));
