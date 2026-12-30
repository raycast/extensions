export type SelectedInputSource = "selection" | "clipboard" | "custom";
export type ResolvedInputSource = "selection" | "clipboard" | "empty";
export type InputReadPolicy = "single" | "dual";

export const DUAL_INPUT_COMMAND_IDS: ReadonlySet<string> = new Set([
  "textPowerTools.compareTextLists",
  "textPowerTools.spreadPaste",
]);

export function getInputReadPolicy(commandId: string | undefined): InputReadPolicy {
  return commandId && DUAL_INPUT_COMMAND_IDS.has(commandId) ? "dual" : "single";
}

export function isDualInputCommand(commandId: string | undefined): boolean {
  return getInputReadPolicy(commandId) === "dual";
}

export function describeInputSource(
  source: SelectedInputSource | ResolvedInputSource,
  resolved: ResolvedInputSource,
): string {
  if (source === "custom") {
    return "Custom";
  }
  if (source === "clipboard") {
    return "Clipboard";
  }
  if (resolved === "selection") {
    return "Selection";
  }
  if (resolved === "clipboard") {
    return "Clipboard";
  }
  return "Empty";
}

export function describeResolvedInputSource(resolved: ResolvedInputSource): string {
  switch (resolved) {
    case "selection":
      return "Selection";
    case "clipboard":
      return "Clipboard";
    case "empty":
    default:
      return "Empty";
  }
}

/** Use the explicit browser source when known, otherwise infer it from the resolved source. */
export function resolveInputSourceKind(
  source: SelectedInputSource | undefined,
  resolved: ResolvedInputSource,
): SelectedInputSource | ResolvedInputSource {
  if (source) {
    return source;
  }
  if (resolved === "selection") {
    return "selection";
  }
  if (resolved === "clipboard") {
    return "clipboard";
  }
  return "empty";
}

/**
 * Compare Texts & Lists uses the first input (selection/custom) and defaults its second input to the clipboard.
 * When the first input itself came from the clipboard (or is empty) and no explicit second input exists,
 * comparing would silently compare the clipboard with itself.
 */
export function requiresCompareSecondInput(
  commandId: string,
  params: Record<string, string>,
  source: SelectedInputSource | ResolvedInputSource,
  resolved: ResolvedInputSource,
): boolean {
  if (commandId !== "textPowerTools.compareTextLists") {
    return false;
  }
  if ((params.secondInput ?? "") !== "") {
    return false;
  }
  if (source === "custom") {
    return false;
  }
  if (source === "selection" && resolved === "selection") {
    return false;
  }
  return true;
}
