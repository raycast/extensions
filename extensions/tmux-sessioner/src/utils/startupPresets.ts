import { getPreferenceValues } from "@raycast/api";

export const NO_STARTUP_COMMAND = "__none__";
export const CUSTOM_STARTUP_COMMAND = "__custom__";

interface StartupPreferences {
  defaultStartupCommand?: string;
  startupPreset1?: string;
  startupPreset2?: string;
  startupPreset3?: string;
  startupPreset4?: string;
}

export interface StartupPresets {
  /** The commands to offer, without duplicates; empty when no preset is configured. */
  presets: string[];
  /** The command selected when the form opens. */
  initialChoice: string;
}

/**
 * Reads the Startup Command Presets preferences. The default startup command is
 * offered too, so it stays one click away even when it isn't among the presets.
 */
export function startupPresets(): StartupPresets {
  const preferences = getPreferenceValues<StartupPreferences>();
  const configured = [
    preferences.startupPreset1,
    preferences.startupPreset2,
    preferences.startupPreset3,
    preferences.startupPreset4,
  ]
    .map((command) => command?.trim() ?? "")
    .filter(Boolean);

  if (configured.length === 0) {
    return { presets: [], initialChoice: NO_STARTUP_COMMAND };
  }

  const defaultCommand = preferences.defaultStartupCommand?.trim() ?? "";
  // Keep the presets in the order configured; the default is only added when it isn't one of them
  const unique = [...new Set(configured)];
  const presets = defaultCommand && !unique.includes(defaultCommand) ? [defaultCommand, ...unique] : unique;

  return { presets, initialChoice: defaultCommand || NO_STARTUP_COMMAND };
}

/** The command to run for a dropdown choice and the text typed for Custom. */
export function resolveStartupCommand(choice: string | undefined, customCommand: string | undefined): string {
  if (choice === CUSTOM_STARTUP_COMMAND) {
    return (customCommand ?? "").trim();
  }

  return choice && choice !== NO_STARTUP_COMMAND ? choice.trim() : "";
}
