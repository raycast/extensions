import { withAccessToken } from "@raycast/utils";
import { createTask, fetchTaskLists } from "../api";
import { refreshMenuBar } from "../menu-bar-refresh";
import { oauthService } from "../oauth";
import { getPreferredTaskList, rememberTaskList } from "../task-lists";

type Input = {
  name: string;
  taskListId?: number;
  deadline?: string;
  deadlineTime?: string;
  notes?: string;
};

async function createTaskTool(input: Input) {
  const taskLists = await fetchTaskLists();

  const taskList =
    taskLists.find((currentTaskList) => currentTaskList.id === input.taskListId) ?? getPreferredTaskList(taskLists);

  if (!taskList) {
    throw new Error("No task list found");
  }

  const task = await createTask({
    ...(input.deadline && { deadline: input.deadline, deadlineTime: input.deadlineTime ?? "" }),
    name: input.name.trim(),
    notes: input.notes?.trim() ?? "",
    taskListId: taskList.id,
  });

  rememberTaskList(taskList.id);

  await refreshMenuBar();

  return {
    deadline: task.deadline,
    deadlineTime: task.deadlineTime,
    id: task.id,
    list: taskList.name,
    name: task.name,
  };
}

export default withAccessToken(oauthService)(createTaskTool);
