import { launchCommand, LaunchType } from "@raycast/api";
import { asDroppyError, CallOptions, widgetDeadline } from "./droppy";
import { describeError, showDroppyFailure } from "./feedback";

/**
 * What a widget's empty state says when its read failed: the refusal's title,
 * and the reason in Droppy's words for an ordinary failure.
 */
export function widgetProblem(error: unknown): { title: string; subtitle: string } {
  const droppyError = asDroppyError(error);
  const description = describeError(droppyError);
  return {
    title: description.title,
    subtitle: droppyError.kind === "failed" ? droppyError.message : description.message,
  };
}

/**
 * Runs a widget action within the widget deadline, well inside the 30 seconds
 * Raycast gives a widget. When Droppy needs longer, for example because it
 * is asking the user, the action continues in `command`, which can wait.
 */
export async function runWidgetAction(command: string, action: (options: CallOptions) => Promise<unknown>) {
  try {
    await action(widgetDeadline());
  } catch (error) {
    const kind = asDroppyError(error).kind;
    if (kind === "timeout" || kind === "asking") {
      await launchCommand({ name: command, type: LaunchType.UserInitiated });
      return;
    }
    await showDroppyFailure(error);
  }
}
