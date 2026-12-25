import { getPreferenceValues, open, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import {
  describeFailure,
  controlStep,
  MEDIA_KEYS,
  type MediaKeyKind,
  StepPreferenceError,
  type FailureAction,
  type MediaKeyName,
} from "./media-keys";
import { MONITOR_CONTROL_DOWNLOAD_URL, MonitorControlError, openMonitorControl, sendMediaKey } from "./monitor-control";

const ACCESSIBILITY_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

export const FAILURE_ACTION_TITLES: Record<FailureAction, string> = {
  sound: "Open Sound Settings",
  download: "Open Download Page",
  open: "Open MonitorControl",
  accessibility: "Open Accessibility Settings",
};

const ACTION_ERROR_TITLES: Record<FailureAction, string> = {
  sound: "Could Not Open Sound Settings",
  download: "Could Not Open Download Page",
  open: "Could Not Open MonitorControl",
  accessibility: "Could Not Open Accessibility Settings",
};

async function performAction(action: FailureAction): Promise<unknown> {
  switch (action) {
    case "sound":
      return open("x-apple.systempreferences:com.apple.Sound-Settings.extension");
    case "download":
      return open(MONITOR_CONTROL_DOWNLOAD_URL);
    case "open":
      return openMonitorControl();
    case "accessibility":
      return open(ACCESSIBILITY_SETTINGS_URL);
  }
}

export async function runFailureAction(action: FailureAction): Promise<void> {
  try {
    await performAction(action);
  } catch (error) {
    await showFailureToast(error, { title: ACTION_ERROR_TITLES[action] });
  }
}

export async function showMediaKeyError(error: unknown): Promise<void> {
  if (error instanceof MonitorControlError) {
    const failure = describeFailure(error.code, error.kind);
    const action = failure.action;
    await showFailureToast(new Error(failure.message), {
      title: failure.title,
      primaryAction: action
        ? {
            title: FAILURE_ACTION_TITLES[action],
            onAction: () => {
              void runFailureAction(action);
            },
          }
        : undefined,
    });
    return;
  }

  if (error instanceof StepPreferenceError) {
    await showFailureToast(error, {
      title: "Invalid Step Size",
      primaryAction: {
        title: "Open Extension Preferences",
        onAction: () => {
          void openExtensionPreferences().catch(async (preferencesError) => {
            await showFailureToast(preferencesError, { title: "Could Not Open Extension Preferences" });
          });
        },
      },
    });
    return;
  }

  await showFailureToast(new Error("Check MonitorControl and try again."), { title: "Could Not Control Display" });
}

export async function runMediaKey(name: MediaKeyName): Promise<void> {
  try {
    await sendMediaKey(name);
  } catch (error) {
    await showMediaKeyError(error);
  }
}

export function configuredStep(kind: MediaKeyKind) {
  return controlStep(kind, getPreferenceValues<Preferences>());
}

export async function runStepCommand(name: Exclude<MediaKeyName, "mute">): Promise<void> {
  try {
    await sendMediaKey(name, configuredStep(MEDIA_KEYS[name].kind));
  } catch (error) {
    await showMediaKeyError(error);
  }
}
