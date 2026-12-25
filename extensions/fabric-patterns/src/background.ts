import { environment, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { join } from "node:path";
import type { RunSpec } from "../lib/argv";
import { recordFinished, settingsOf, startBackground } from "../lib/background";
import { modelUsed } from "../lib/history";
import type { RunResult } from "../lib/runner";
import { inputSubject, outputFileName, runLabel } from "../lib/output";
import { ANSWER_REFUSED, errorText, PATTERNS_ROOT } from "./deliver";

export const RUNS_DIR = join(environment.supportPath, "runs");
const WRAPPER = join(environment.assetsPath, "fabric-bg.sh");

/** Starts a detached run and closes Raycast with a HUD. Returns false if it could not start. */
export async function runInBackground(
  fabricPath: string,
  spec: RunSpec,
  inputLabel: string,
  outputFolder: string,
): Promise<boolean> {
  try {
    await startBackground({
      runsDir: RUNS_DIR,
      wrapper: WRAPPER,
      fabricPath,
      spec,
      inputLabel,
      outputFolder,
      finalName: outputFileName(runLabel(spec), inputSubject(spec.input), new Date()),
      patternsRoot: PATTERNS_ROOT,
      refused: ANSWER_REFUSED,
    });
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't start the run", message: errorText(e) });
    return false;
  }
  await showHUD(`Running ${runLabel(spec)} in the background`);
  refreshMenu();
  return true;
}

/**
 * Asks Fabric Runs to redraw now rather than at its next tick. It refuses until Fabric Runs has been
 * opened once (an optional command), and that changes nothing for the caller.
 */
function refreshMenu() {
  void launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
}

/**
 * Records a run that ended in the Result view, so Fabric History and the menu hold every run (ISC-131).
 * A record that can't be written leaves the run itself untouched: the answer is already on screen and
 * delivered, and History is a convenience on top of that.
 */
export function recordForegroundRun(spec: RunSpec, inputLabel: string, startedAt: Date, result: RunResult) {
  try {
    recordFinished(RUNS_DIR, {
      pattern: runLabel(spec),
      inputLabel,
      model: modelUsed(spec),
      settings: settingsOf(spec),
      startedAt,
      result,
    });
  } catch {
    return;
  }
  refreshMenu();
}
