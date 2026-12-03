import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { completeTask } from "../api/complete.task";
import { deleteTask } from "../api/delete-task";
import { cleanupPerspective } from "../api/cleanup";

/**
 * Runs an OmniFocus action with an animated toast ("Completing task…") that turns into the success toast, then
 * refreshes the list. Returns true if the action succeeded.
 */
async function runWithProgress(
  progressTitle: string,
  successTitle: string,
  failureTitle: string,
  action: () => Promise<unknown>,
  onTaskUpdated?: () => Promise<void>,
) {
  const toast = await showToast({ style: Toast.Style.Animated, title: progressTitle });
  try {
    await action();
  } catch (error) {
    await showFailureToast(error, { title: failureTitle });
    return false;
  }
  toast.style = Toast.Style.Success;
  toast.title = successTitle;
  await onTaskUpdated?.();
  return true;
}

export function useTaskActions(onTaskUpdated?: () => Promise<void>) {
  /** Asks for confirmation first. Returns true if the task was deleted. */
  async function actionDelete(id: string) {
    const confirmed = await confirmAlert({
      title: "Delete Task?",
      message: "The task will be deleted from OmniFocus.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return false;
    }
    return runWithProgress(
      "Deleting task…",
      "Task deleted!",
      "Couldn't delete the task",
      () => deleteTask(id),
      onTaskUpdated,
    );
  }

  /** Returns true if the task was completed. */
  async function actionComplete(id: string) {
    return runWithProgress(
      "Completing task…",
      "Task completed!",
      "Couldn't complete the task",
      () => completeTask(id),
      onTaskUpdated,
    );
  }

  async function actionCleanup() {
    await runWithProgress(
      "Cleaning up…",
      "Perspective cleaned up!",
      "Couldn't clean up the perspective",
      cleanupPerspective,
      onTaskUpdated,
    );
  }

  return {
    actionDelete,
    actionComplete,
    actionCleanup,
  };
}
