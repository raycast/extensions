import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { formatErrorMessage } from "./api/errors";
import { getOpenTodoClient } from "./api/instance";
import { formatDurationMinutes } from "./lib/dates";
import { safeText } from "./lib/e2ee";

export default async function ToggleTimerCommand() {
  const client = getOpenTodoClient();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Checking OpenTodo timer…",
  });

  try {
    const { entry } = await client.getRunningTimeEntry();
    if (entry) {
      const stopped = await client.stopTimer(entry);
      const mins =
        stopped.minutes ??
        Math.max(
          1,
          Math.round(
            ((stopped.endedAt ?? Date.now()) - stopped.startedAt) / 60_000,
          ),
        );
      toast.style = Toast.Style.Success;
      toast.title = `Stopped: ${safeText(entry.taskTitle, "Timer")}`;
      toast.message = `${formatDurationMinutes(mins)} logged`;
      return;
    }

    await launchCommand({
      name: "time-tracker",
      type: LaunchType.UserInitiated,
    });
    toast.style = Toast.Style.Success;
    toast.title = "No running timer — opened Time Tracker";
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Timer action failed";
    toast.message = formatErrorMessage(err);
  }
}
