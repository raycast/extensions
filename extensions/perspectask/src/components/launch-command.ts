import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export interface CreateTaskLaunchContext {
  parentId?: string;
}

/** launchCommand rejects when the user disabled the target command, so the failure is shown instead of lost. */
async function launch(name: string, title: string, context?: object) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(context ? { context } : {}) });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${title}` });
  }
}

export const launchCreateTask = (context?: CreateTaskLaunchContext) => launch("create-task", "Create Task", context);

export const launchSearchTasks = () => launch("search-tasks", "Search Tasks");

export const launchSearchTimers = () => launch("search-timers", "Search Timers");
