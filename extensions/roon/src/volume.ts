import type { Roon } from "./roon";
import { checkVolume, type Zone } from "./view.ts";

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

// Music that starts here is not heard. An output that cannot be muted, as with a fixed volume, still sounds in a group.
export const isSilent = ({ outputs = [] }: Zone) =>
  outputs.length > 0 && outputs.every(({ volume }) => volume?.is_muted);

// Returns what has been done, with the outputs of a group that keep playing.
export async function mute(roon: Pick<Roon, "mute">, zone: Zone, muted: boolean) {
  const outputs = mutable(zone);
  if (!outputs.length) {
    adjustable(zone);
    throw new Error(`${zone.display_name} only supports volume up and down`);
  }
  await Promise.all(outputs.map((output) => roon.mute(output, muted)));
  if (!muted) return "Unmuted";
  const others = zone.outputs!.filter((output) => !outputs.includes(output));
  return others.length ? `Muted, except ${others.map((output) => output.display_name).join(", ")}` : "Muted";
}
export const toggleMute = (roon: Pick<Roon, "mute">, zone: Zone) => mute(roon, zone, !isMuted(zone));

export async function stepVolume(roon: Pick<Roon, "stepVolume">, zone: Zone, steps: 1 | -1) {
  await Promise.all(adjustable(zone).map((output) => roon.stepVolume(output, steps)));
  return steps > 0 ? "Volume Up" : "Volume Down";
}

// The outputs that take this level. All of them are checked first, so a group is never left half changed.
export function checkLevel(zone: Zone, level: string) {
  const outputs = adjustable(zone);
  // 0 is silence on one scale and the loudest in decibels.
  if (new Set(outputs.map(({ volume }) => volume?.type)).size > 1) {
    throw new Error(`The outputs of ${zone.display_name} have different volume scales`);
  }
  return outputs.map((output) => ({ output, value: checkVolume(output, level) }));
}

export async function setVolume(roon: Pick<Roon, "setVolume">, zone: Zone, level: string) {
  await Promise.all(checkLevel(zone, level).map(({ output, value }) => roon.setVolume(output, value)));
  return `Volume ${level.trim()}`;
}
