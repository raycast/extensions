import type { Roon } from "./roon";
import type { Zone } from "./view";

export function adjustable(zone: Zone) {
  const outputs = (zone.outputs ?? []).filter((output) => output.volume);
  if (!outputs.length) throw new Error(`${zone.display_name} has a fixed volume`);
  return outputs;
}

// Outputs with only plus and minus do not say whether they are muted, so mute is left to the others.
export const mutable = ({ outputs = [] }: Zone) => outputs.filter(({ volume }) => volume?.is_muted !== undefined);
export const isMuted = (zone: Zone) => {
  const outputs = mutable(zone);
  return outputs.length > 0 && outputs.every(({ volume }) => volume?.is_muted);
};

// Returns what has been done, with the outputs of a group that keep playing.
export async function toggleMute(roon: Pick<Roon, "mute">, zone: Zone) {
  const outputs = mutable(zone);
  if (!outputs.length) {
    adjustable(zone);
    throw new Error(`${zone.display_name} only supports volume up and down`);
  }
  const muted = !isMuted(zone);
  await Promise.all(outputs.map((output) => roon.mute(output, muted)));
  if (!muted) return "Unmuted";
  const others = zone.outputs!.filter((output) => !outputs.includes(output));
  return others.length ? `Muted, except ${others.map((output) => output.display_name).join(", ")}` : "Muted";
}

export async function stepVolume(roon: Pick<Roon, "stepVolume">, zone: Zone, steps: 1 | -1) {
  await Promise.all(adjustable(zone).map((output) => roon.stepVolume(output, steps)));
  return steps > 0 ? "Volume Up" : "Volume Down";
}
