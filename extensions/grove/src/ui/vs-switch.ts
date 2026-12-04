import { ensure_foreground, switch_to_solution } from "rust:../../rust";
import { groveLog } from "./grove";

/** Give up on a Visual Studio that does not answer (a modal dialog, a long build) after this long. */
const LOOKUP_TIMEOUT_MS = 3000;

/**
 * Windows: brings the Visual Studio that already has `solution` open to the front. Resolves to
 * its main window handle, or undefined when no running Visual Studio has it open (or the lookup
 * failed or took too long), in which case the caller starts Visual Studio as usual.
 * Call it while Raycast is still in front: the right to change the foreground window passes on
 * only from the foreground process.
 */
export async function switchToOpenSolution(solution: string): Promise<number | undefined> {
  if (process.platform !== "win32") {
    return undefined;
  }
  const log = groveLog();
  try {
    const result = await Promise.race([
      switch_to_solution(solution),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), LOOKUP_TIMEOUT_MS)),
    ]);
    if (result === undefined) {
      log.write(`VS lookup for ${solution} timed out after ${LOOKUP_TIMEOUT_MS / 1000} s`);
      return undefined;
    }
    log.write(`VS lookup for ${solution}: ${result.notes}`);
    return result.window ?? undefined;
  } catch (error) {
    log.error(`VS lookup for ${solution} failed`, error);
    return undefined;
  }
}

/** After Raycast has hidden itself: brings the window back to the front if focus moved away again. */
export async function keepInFront(window: number): Promise<void> {
  try {
    const notes = await ensure_foreground(window);
    groveLog().write(`VS window ${window} after Raycast hid: ${notes || "in front"}`);
  } catch (error) {
    groveLog().error(`Keeping VS window ${window} in front failed`, error);
  }
}
