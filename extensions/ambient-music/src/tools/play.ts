import { allStyles, currentStyle, readState, refreshMenuBar, writeState } from "../lib";

type Input = {
  /** true to play, false to stop */
  playing: boolean;
  /** Id of the style to switch to, from the get-styles tool. Leave out to keep the current style. */
  style?: string;
  /** Volume 0-100. Leave out to keep the current volume. */
  volume?: number;
};

/**
 * Play or stop the ambient music, and optionally switch the style or set the volume.
 */
export default async function tool(input: Input) {
  const state = readState();
  const patch: { playing: boolean; style?: string; volume?: number } = { playing: !!input.playing };
  if (input.style) {
    if (!allStyles(state).some((s) => s.id === input.style)) throw new Error("No style with the id " + input.style);
    patch.style = input.style;
  }
  if (typeof input.volume === "number") patch.volume = input.volume;
  const next = writeState(patch);
  await refreshMenuBar();
  return { playing: next.playing, style: currentStyle(next).label, volume: next.volume };
}
