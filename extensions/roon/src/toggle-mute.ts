import { runOnZone } from "./run";
import { adjustable } from "./volume";

export default () =>
  runOnZone(async (roon, zone) => {
    const outputs = adjustable(zone);
    const muted = !outputs.every((output) => output.volume?.is_muted);
    await Promise.all(outputs.map((output) => roon.mute(output, muted)));
    return muted ? "Muted" : "Unmuted";
  });
