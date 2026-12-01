import {
  closeMainWindow,
  environment,
  getPreferenceValues,
  showHUD,
} from "@raycast/api";
import { moveWindows } from "swift:../swift";
import { displayNumber } from "./display-number";

export type MoveMode = "move" | "swap" | "gather" | "next" | "previous";
interface Preferences {
  relativePosition: boolean;
  scaleSize: boolean;
  keepInside: boolean;
  showNotification: boolean;
}
interface MoveResult {
  elapsedMs: number;
  discoveryMs: number;
  transferMs: number;
  appTimingsMs: Record<string, number>;
  moved: number;
  failed: number;
  skipped: number;
  constrained: number;
  skipReasons: Record<string, number>;
  details: string[];
}

export async function runMove(
  mode: MoveMode,
  from?: string,
  to?: string,
): Promise<void> {
  try {
    const source = from === undefined ? 0 : displayNumber(from);
    const destination = to === undefined ? 0 : displayNumber(to);
    const preferences = getPreferenceValues<Preferences>();
    // Restores the previous application before native focused-window lookup.
    await closeMainWindow();
    const result: MoveResult = JSON.parse(
      await moveWindows(
        mode,
        source,
        destination,
        preferences.relativePosition,
        preferences.scaleSize,
        preferences.keepInside,
        environment.supportPath,
      ),
    );
    console.info(
      `Display Manager ${mode} (${source} -> ${destination}): ${result.moved} moved, ${result.failed} failed, ${result.skipped} skipped, ${result.constrained} geometry differences; ${result.elapsedMs} ms total (${result.discoveryMs} ms discovery, ${result.transferMs} ms transfer); skip reasons: ${JSON.stringify(result.skipReasons)}`,
    );
    console.info(
      `Window API time by app (ms): ${JSON.stringify(result.appTimingsMs)}`,
    );
    if (result.details.length) console.warn(result.details.join("\n"));
    if (
      preferences.showNotification ||
      result.failed ||
      result.skipped ||
      result.details.length
    ) {
      await showHUD(
        `${result.moved} moved · ${result.failed} failed · ${result.skipped} skipped · ${result.constrained} constrained${result.details.length ? ` · ${result.details.length} warnings (see extension logs)` : ""}`,
      );
    }
  } catch (error) {
    console.error(
      `Display Manager ${mode}: ${error instanceof Error ? error.message : String(error)}`,
    );
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}
