import { type LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { relativeDay, todayKey } from "./domain";
import { taskFromLine } from "./lib/actions";
import { api, capitalise, showError } from "./lib/weekboard";

export default async function AddTask({
  arguments: args,
  fallbackText,
}: LaunchProps<{ arguments: Arguments.AddTask }>) {
  const today = todayKey();
  const payload = taskFromLine(fallbackText ?? args.text, today);
  if (!payload) {
    await showToast({ style: Toast.Style.Failure, title: "The task needs a title" });
    return;
  }
  await showToast({ style: Toast.Style.Animated, title: "Adding task" });
  try {
    const task = await api((c) => c.tasks.create({ payload }));
    await showHUD(`${capitalise(relativeDay(task.day, today))}: ${task.title}`, { clearRootSearch: true });
  } catch (e) {
    await showError("Task not added", e);
  }
}
