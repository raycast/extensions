import { Action, Clipboard, Icon, LaunchType, Toast, launchCommand, showHUD, showToast } from "@raycast/api";
import { TscliError } from "../api/tscli";
import { feedbackErrorFrom, stashFeedbackError } from "../lib/feedback";

/**
 * Recovery launches (`doctor`, `report-issue`, …) throw when the destination
 * command is disabled, not installed, or missing — so a launch that fails would
 * otherwise leave the user with nothing on screen. Await it and surface the
 * failure as a handled toast.
 */
export async function launchRecoveryCommand(name: string, title: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (e) {
    await showToast({ style: Toast.Style.Failure, title, message: String(e) });
  }
}

/**
 * The standard error action set (COMPARISON A4/A5/A6): Try Again (optional, when
 * `onRetry` is given), Run Doctor, Copy Error, Report Issue / Feedback. Rendered
 * as an array so callers can splice it into any `ActionPanel` — one definition
 * shared by the root error view (ErrorList), the setup guide (SetupGuide), and
 * write-failure states.
 */
export function errorDiagnosisActions(error: unknown, onRetry?: () => Promise<void> | void) {
  const te = error instanceof TscliError ? error : undefined;
  const diagnostic = te ? te.toDiagnostic() : String(error);

  const actions = [
    ...(onRetry ? [<Action key="try-again" title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />] : []),
    <Action
      key="run-doctor"
      title="Run Doctor"
      icon={Icon.Wrench}
      onAction={() => launchRecoveryCommand("doctor", "Could not run Doctor")}
    />,
    <Action
      key="copy-error"
      title="Copy Error"
      icon={Icon.Clipboard}
      onAction={async () => {
        await Clipboard.copy(diagnostic);
        await showHUD("Diagnostic copied");
      }}
    />,
    <Action
      key="report-issue"
      title="Report Issue / Feedback"
      icon={Icon.Bubble}
      onAction={async () => {
        await stashFeedbackError(feedbackErrorFrom(error));
        await launchRecoveryCommand("report-issue", "Could not open Report Issue");
      }}
    />,
  ];

  return actions;
}
