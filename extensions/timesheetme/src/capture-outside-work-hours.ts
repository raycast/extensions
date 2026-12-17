import { runHudAction, tsm } from "./lib/tsm";

/** Starts capture now even outside the work hours (until work hours start again or the app restarts). */
export default async function CaptureOutsideWorkHours() {
  await runHudAction(() => tsm().captureOutsideWorkHours(), "Capturing outside work hours");
}
