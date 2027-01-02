import { closeMainWindow, open, showToast, Toast } from "@raycast/api";
import * as path from "node:path";
import { LaunchHistory } from "../core/index/history";
import { LaunchAction } from "../core/launch/model";
import { startProcess } from "../core/launch/process";
import { dataDir, errorText, groveLog } from "./grove";
import { keepInFront, switchToOpenSolution } from "./vs-switch";

/** Raycast hiding itself can move the focus again; look once more after this long. */
const RECHECK_AFTER_HIDE_MS = 300;

/**
 * Runs a planned action. A solution that is already open in Visual Studio is switched to instead
 * of started again (Windows). Opening with the OS goes through Raycast; programs are started by
 * Grove. On success the launch is recorded (when it counts as one) and Raycast closes; on
 * failure a toast says why and Raycast stays open.
 */
export async function runAction(action: LaunchAction): Promise<void> {
  const spec = action.spec;
  if (!spec) {
    return;
  }

  if (action.kind === "visualStudio" && action.historyPath) {
    const window = await switchToOpenSolution(action.historyPath);
    if (window !== undefined) {
      recordLaunch(action);
      await closeMainWindow({ clearRootSearch: true });
      await new Promise((r) => setTimeout(r, RECHECK_AFTER_HIDE_MS));
      await keepInFront(window);
      return;
    }
  }

  let error: string | undefined;
  if (spec.shell && !spec.admin) {
    try {
      await open(spec.file, spec.app);
    } catch (e) {
      error = `Could not open ${path.basename(spec.file)}: ${errorText(e)}`;
    }
  } else {
    error = await startProcess(spec);
  }

  if (error) {
    groveLog().write(`${action.title}: ${error}`);
    await showToast({ style: Toast.Style.Failure, title: error });
    return;
  }
  recordLaunch(action);
  await closeMainWindow({ clearRootSearch: true });
}

function recordLaunch(action: LaunchAction): void {
  if (action.historyPath) {
    new LaunchHistory(dataDir()).load().record(action.historyPath);
  }
}
