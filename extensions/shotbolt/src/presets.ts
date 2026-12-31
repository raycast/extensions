import {
  environment,
  launchCommand,
  LaunchType,
  LocalStorage,
  updateCommandMetadata,
} from "@raycast/api";
import { captureActions, captureRequest } from "./capture-options";
import { runShotbolt, ShotboltRequest, showFailure } from "./shotbolt";

export const slots = [1, 2, 3] as const;
export type Slot = (typeof slots)[number];

export const presetCommands = {
  area: "Capture Area",
  window: "Capture Window",
  fullscreen: "Capture Fullscreen",
  "previous-area": "Capture Previous Area",
  timer: "Self Timer",
  scrolling: "Scrolling Capture",
  workflow: "Run Workflow",
  "pin-file": "Pin Image File",
};

export type Preset = {
  label: string;
  command: keyof typeof presetCommands;
  action?: string;
  mode?: "area" | "window" | "fullscreen";
  seconds?: string;
  direction?: string;
  workflow?: string;
  source?: string;
  path?: string;
};

export type PresetState = Preset | "invalid" | "unavailable" | undefined;

function validOption(value: unknown, choices: readonly string[]) {
  return (
    value === undefined ||
    value === "" ||
    (typeof value === "string" && choices.includes(value))
  );
}

export async function readPreset(slot: Slot): Promise<PresetState> {
  let saved;
  try {
    saved = await LocalStorage.getItem(`shotbolt-preset-${slot}`);
  } catch {
    return "unavailable";
  }
  if (saved === undefined) return undefined;
  if (typeof saved !== "string") return "invalid";
  try {
    const p = JSON.parse(saved);
    if (
      typeof p?.label !== "string" ||
      !p.label.trim() ||
      typeof p.command !== "string" ||
      !Object.hasOwn(presetCommands, p.command) ||
      !validOption(p.action, captureActions) ||
      !validOption(p.seconds, ["3", "5", "10"]) ||
      !validOption(p.mode, ["area", "window", "fullscreen"]) ||
      !validOption(p.source, ["clipboard", "latest"]) ||
      !validOption(p.direction, ["up", "down"]) ||
      (p.path !== undefined && typeof p.path !== "string") ||
      (p.workflow !== undefined && typeof p.workflow !== "string") ||
      (p.command === "workflow" && !p.workflow?.trim())
    )
      return "invalid";
    return p;
  } catch {
    return "invalid";
  }
}

export async function getPreset(slot: Slot): Promise<Preset | undefined> {
  const saved = await readPreset(slot);
  if (saved === "unavailable")
    throw new Error(`Could not read preset ${slot}. Try again.`);
  if (saved === "invalid")
    throw new Error(
      `Repair or clear preset ${slot} in Configure Shotbolt Presets.`,
    );
  return saved;
}

export async function setPreset(slot: Slot, preset?: Preset) {
  const key = `shotbolt-preset-${slot}`;
  if (preset) await LocalStorage.setItem(key, JSON.stringify(preset));
  else await LocalStorage.removeItem(key);
  try {
    await launchCommand({
      name: `preset-${slot}`,
      type: LaunchType.Background,
    });
  } catch (error) {
    console.error("Could not refresh the preset subtitle", error);
  }
}

export function presetRequest(preset: Preset): ShotboltRequest {
  switch (preset.command) {
    case "area":
    case "window":
    case "fullscreen":
    case "previous-area":
      return captureRequest(preset.command, preset.action);
    case "timer":
      return [
        `capture-${preset.mode || "area"}-timer`,
        preset.seconds ? { seconds: preset.seconds } : undefined,
      ];
    case "scrolling":
      return [
        "scrolling-capture",
        preset.direction ? { direction: preset.direction } : undefined,
      ];
    case "workflow": {
      const name = preset.workflow?.trim();
      if (!name) throw new Error("Enter the name of a Shotbolt workflow.");
      return [
        "run-workflow",
        preset.source ? { name, source: preset.source } : { name },
      ];
    }
    case "pin-file":
      return preset.path
        ? ["pin-file", { path: preset.path }]
        : ["pin-image-file"];
  }
}

export async function runPresetCommand(slot: Slot) {
  try {
    const preset = await getPreset(slot);
    if (environment.launchType === LaunchType.Background) {
      await updateCommandMetadata({
        subtitle: preset ? `Shotbolt · ${preset.label}` : null,
      });
    } else if (preset) {
      await runShotbolt(...presetRequest(preset));
    } else {
      await launchCommand({
        name: "configure-presets",
        type: LaunchType.UserInitiated,
        context: { slot },
      });
    }
  } catch (error) {
    await showFailure("Could not run Shotbolt preset", error);
  }
}
