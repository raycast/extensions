import { Alert, confirmAlert, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { completeTask } from "../api/complete.task";
import { deleteTask } from "../api/delete-task";
import { cleanupPerspective } from "../api/cleanup";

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

    try {
      await deleteTask(id);
      await showToast({
        title: "Task deleted!",
        style: Toast.Style.Success,
      });
      await onTaskUpdated?.();
      return true;
    } catch {
      await showFailureToast("An error occurred while deleting the task.");
      return false;
    }
  }

  /** Returns true if the task was completed. */
  async function actionComplete(id: string) {
    try {
      await completeTask(id);
      await showToast({
        title: "Task completed!",
        style: Toast.Style.Success,
      });
      await onTaskUpdated?.();
      return true;
    } catch {
      await showFailureToast("An error occurred while completing the task.");
      return false;
    }
  }

  async function actionCleanup() {
    try {
      await cleanupPerspective();
      await showToast({
        title: "Perspective cleaned up!",
        style: Toast.Style.Success,
      });
      await onTaskUpdated?.();
    } catch {
      await showFailureToast("An error occurred while cleaning up the perspective.");
    }
  }

  return {
    actionDelete,
    actionComplete,
    actionCleanup,
  };
}
