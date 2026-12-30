import { Tool } from "@raycast/api";
import { getPreset, presetCommands, presetRequest, slots } from "../presets";
import { openShotboltLink } from "../shotbolt";

type Input = {
  /** The saved preset’s label, or 1, 2, or 3 if the user gave a slot number. */
  preset: string;
};

async function findPreset(input: string) {
  const name = input.trim().toLowerCase();
  const slot = slots.find((slot) => String(slot) === name);
  if (slot) {
    const preset = await getPreset(slot);
    if (preset) return preset;
  } else {
    const presets = await Promise.all(slots.map(getPreset));
    const matches = presets.filter(
      (item) => item?.label.toLowerCase() === name,
    );
    if (matches.length > 1)
      throw new Error(
        "More than one preset has that label. Ask for the slot number.",
      );
    if (matches[0]) return matches[0];
  }
  throw new Error(
    "No saved Shotbolt preset matches. Check Configure Shotbolt Presets for the label or slot.",
  );
}

export const confirmation: Tool.Confirmation<Input> = async ({ preset }) => {
  const saved = await findPreset(preset);
  const detail = [presetCommands[saved.command], saved.workflow, saved.action]
    .filter(Boolean)
    .join(" · ");
  return { message: `Run “${saved.label}” in Shotbolt?\n${detail}` };
};

export default async function runPreset({ preset }: Input) {
  const saved = await findPreset(preset);
  await openShotboltLink(...presetRequest(saved));
  return `Sent the “${saved.label}” preset to Shotbolt.`;
}
