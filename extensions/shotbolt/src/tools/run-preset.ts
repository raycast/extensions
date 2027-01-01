import { Tool } from "@raycast/api";
import { presetCommands, presetRequest } from "../presets";
import { openShotboltLink } from "../shotbolt";
import { resolvePreset } from "./resolve-preset";

type Input = {
  /** The same label or slot number passed to resolve-preset. */
  preset: string;
  /** The exact version returned by resolve-preset for this request. */
  version: string;
};

async function checkedPreset({ preset, version }: Input) {
  const current = await resolvePreset(preset);
  if (current.version !== version) {
    throw new Error(
      "Preset changed. Look it up again and request confirmation before running it.",
    );
  }
  return current.saved;
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const saved = await checkedPreset(input);
  const detail = [
    presetCommands[saved.command],
    saved.workflow,
    saved.source,
    saved.action,
    saved.mode,
    saved.seconds && `${saved.seconds}s`,
    saved.direction,
    saved.path,
  ]
    .filter(Boolean)
    .join(" · ");
  return { message: `Run “${saved.label}” in Shotbolt?\n${detail}` };
};

export default async function runPreset(input: Input) {
  const saved = await checkedPreset(input);
  await openShotboltLink(...presetRequest(saved));
  return `Sent the “${saved.label}” preset to Shotbolt.`;
}
