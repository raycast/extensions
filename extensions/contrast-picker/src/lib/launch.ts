import { LaunchType, launchCommand } from "@raycast/api";
import { ContrastContext, PickFlow, PickTarget } from "./types";

const RESULT_COMMAND: Record<PickFlow, string> = {
  contrast: "check-contrast",
  vision: "color-blindness",
  matrix: "palette-matrix",
  palette: "generate-palette",
};

/** Opens the result command of a flow with the given colors. */
export function openResult(context: ContrastContext, flow: PickFlow = "contrast") {
  const data: ContrastContext =
    flow === "matrix"
      ? { colors: context.colors }
      : flow === "palette"
        ? { foreground: context.foreground, name: context.name }
        : { foreground: context.foreground, background: context.background };
  return launchCommand({ name: RESULT_COMMAND[flow], type: LaunchType.UserInitiated, context: data });
}

/**
 * Asks "Pick & Check Contrast" to pick one or both colors. The Raycast window must close while the
 * eyedropper is open, so the colors that are kept travel in the launch context and come back afterwards.
 */
export function pickAgain(pick: PickTarget, current: ContrastContext, flow: PickFlow = "contrast") {
  return launchCommand({
    name: "pick-and-check",
    type: LaunchType.UserInitiated,
    context: { foreground: current.foreground, background: current.background, pick, flow } satisfies ContrastContext,
  });
}

/** Picks a new base color for the palette generator. The name comes back with the color. */
export function pickBaseColor(color: string | undefined, name: string | undefined) {
  return launchCommand({
    name: "pick-and-check",
    type: LaunchType.UserInitiated,
    context: { foreground: color, name, pick: "foreground", flow: "palette" } satisfies ContrastContext,
  });
}

/** Picks one more color (or more, until Escape, when `repeat` is set) and opens Palette Matrix with the list. */
export function pickForMatrix(colors: string[], repeat = false) {
  return launchCommand({
    name: "pick-and-check",
    type: LaunchType.UserInitiated,
    context: { colors, flow: "matrix", repeat } satisfies ContrastContext,
  });
}
