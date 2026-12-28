import { runOnZone } from "./run";
import { nextRepeat, REPEAT_LABELS } from "./view";

export default () =>
  runOnZone(async (roon, zone) => {
    const loop = nextRepeat(zone.settings?.loop ?? "disabled");
    await roon.changeSettings(zone, { loop });
    return `Repeat ${REPEAT_LABELS[loop]}`;
  });
