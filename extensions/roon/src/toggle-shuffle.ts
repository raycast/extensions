import { runOnZone } from "./run";

export default () =>
  runOnZone(async (roon, zone) => {
    const shuffle = !zone.settings?.shuffle;
    await roon.changeSettings(zone, { shuffle });
    return shuffle ? "Shuffle On" : "Shuffle Off";
  });
