import { showHUD } from "@raycast/api";
import { api, type RecordingAction } from "./meetings";
import { errorMessage } from "./errors";

export async function recordingCommand(action: RecordingAction) {
  try {
    await showHUD(await api.recording(action));
  } catch (error) {
    await showHUD(errorMessage(error));
  }
}
