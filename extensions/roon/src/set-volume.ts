import type { LaunchProps } from "@raycast/api";
import { runOnZone } from "./run";
import { checkVolume } from "./view";
import { adjustable } from "./volume";

export default ({ arguments: { level } }: LaunchProps<{ arguments: Arguments.SetVolume }>) =>
  runOnZone(async (roon, zone) => {
    // Every output is checked first, so a group is never left half changed.
    const changes = adjustable(zone).map((output) => ({ output, value: checkVolume(output, level) }));
    await Promise.all(changes.map(({ output, value }) => roon.setVolume(output, value)));
    return `Volume ${level.trim()}`;
  });
