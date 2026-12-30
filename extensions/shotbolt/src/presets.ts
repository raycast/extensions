import {
  environment,
  launchCommand,
  LaunchType,
  LocalStorage,
  updateCommandMetadata,
} from "@raycast/api";
import { captureRequest } from "./capture-options";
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

export async function getPreset(slot: Slot): Promise<Preset | undefined> {
  const saved = await LocalStorage.getItem<string>(`shotbolt-preset-${slot}`);
  return saved ? JSON.parse(saved) : undefined;
}

export async function setPreset(slot: Slot, preset?: Preset) {
  const key = `shotbolt-preset-${slot}`;
  if (preset) await LocalStorage.setItem(key, JSON.stringify(preset));
  else await LocalStorage.removeItem(key);
  await launchCommand({ name: `preset-${slot}`, type: LaunchType.Background });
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
