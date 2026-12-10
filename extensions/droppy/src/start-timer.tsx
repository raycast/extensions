import { Alert, confirmAlert, LaunchProps, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { asDroppyError, tool } from "./lib/droppy";
import { showDroppyFailure } from "./lib/feedback";
import { formatMinutes } from "./lib/format";
import { DroppyIcon } from "./lib/theme";

/** Pomodoro's own bounds (PomodoroManager.minTimerMinutes / maxTimerMinutes), as timer_start enforces them. */
const MIN_MINUTES = 1;
const MAX_MINUTES = 480;

function parseMinutes(text: string): number | undefined {
  const match = /^\s*(\d+)\s*(m|min|mins|minutes?)?\s*$/i.exec(text);
  return match ? Number(match[1]) : undefined;
}

/** Droppy refuses a start while a session runs and names `replace_running` in the refusal. */
function runningRefusal(error: unknown): string | undefined {
  const droppyError = asDroppyError(error);
  return droppyError.kind === "failed" && /replace_running/.test(droppyError.message) ? droppyError.message : undefined;
}

function replaceQuestion(message: string): { title: string; message: string } {
  const what = message.split(/\.\s+Stop it/)[0].trim();
  const session = /^A (.+?) session is running/.exec(what);
  const name = session ? session[1] : /stopwatch is running/i.test(what) ? "Stopwatch" : "Session";
  return { title: `Replace the Running ${name}?`, message: `${what}.` };
}

export default async function Command(props: LaunchProps<{ arguments: Arguments.StartTimer }>) {
  const minutes = parseMinutes(props.arguments.minutes ?? "");
  if (minutes === undefined || minutes < MIN_MINUTES || minutes > MAX_MINUTES) {
    await showFailureToast(`Not a length Droppy can time: “${props.arguments.minutes ?? ""}”`, {
      title: `Pick ${MIN_MINUTES} to ${MAX_MINUTES} Minutes`,
      message: "Droppy timers run whole minutes, up to 8 hours.",
    });
    return;
  }

  try {
    try {
      await tool("timer_start", { minutes });
    } catch (error) {
      const refusal = runningRefusal(error);
      if (!refusal) throw error;
      const question = replaceQuestion(refusal);
      const replace = await confirmAlert({
        title: question.title,
        message: question.message,
        icon: DroppyIcon,
        primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
      });
      if (!replace) {
        await showHUD("Kept the running session");
        return;
      }
      await tool("timer_start", { minutes, replace_running: true });
    }
    await showHUD(`Timer started: ${formatMinutes(minutes)}`);
  } catch (error) {
    await showDroppyFailure(error);
  }
}
