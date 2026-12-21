import { runHudAction, tsm } from "./lib/tsm";

/**
 * Toggles recording: pauses it when it records, resumes it when paused. Enabled but outside the work hours
 * (not recording), it records anyway until the work hours start again, like the tray's "Capture anyway".
 */
export default async function ToggleCapture() {
  let message = "Capture paused";
  await runHudAction(
    async () => {
      const status = await tsm().getCaptureStatus();
      const recording = status.captureEnabled && (status.withinWorkHours || status.workHoursOverride);
      if (recording) {
        await tsm().stopCapture();
      } else if (status.withinWorkHours) {
        await tsm().startCapture();
        message = "Capture resumed";
      } else {
        await tsm().captureOutsideWorkHours();
        message = "Capturing outside work hours";
      }
    },
    () => message,
  );
}
