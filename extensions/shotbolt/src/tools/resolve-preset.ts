import { createHash } from "node:crypto";
import { getPreset, readPreset, slots } from "../presets";

type Input = {
  /** The exact saved label or slot number (1, 2, or 3). */
  preset: string;
};

export async function resolvePreset(input: string) {
  const name = input.trim().toLowerCase();
  const slot = slots.find((slot) => String(slot) === name);
  let selected = slot;
  let saved = slot && (await getPreset(slot));
  if (!slot) {
    const states = await Promise.all(slots.map(readPreset));
    if (states.includes("unavailable"))
      throw new Error("Could not check all preset labels. Try a slot number.");
    const matches = states.flatMap((state, index) =>
      typeof state === "object" && state.label.trim().toLowerCase() === name
        ? [{ slot: slots[index], preset: state }]
        : [],
    );
    if (matches.length > 1)
      throw new Error(
        "More than one preset has that label. Ask for the slot number.",
      );
    selected = matches[0]?.slot;
    saved = matches[0]?.preset;
  }
  if (!saved) {
    throw new Error(
      "No saved Shotbolt preset matches. Check Configure Shotbolt Presets for the label or slot.",
    );
  }
  const version = createHash("sha256")
    .update(JSON.stringify([selected, saved]))
    .digest("hex")
    .slice(0, 16);
  return { saved, version };
}

export default async function lookup({ preset }: Input) {
  const { version } = await resolvePreset(preset);
  return { version };
}
