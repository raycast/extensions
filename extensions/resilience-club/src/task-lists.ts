import { Cache } from "@raycast/api";

const cache = new Cache();
const lastTaskListKey = "lastTaskListId";

export function rememberTaskList(taskListId: number) {
  cache.set(lastTaskListKey, String(taskListId));
}

export function getPreferredTaskList(taskLists: TaskList[]): TaskList | undefined {
  const lastTaskListId = Number(cache.get(lastTaskListKey));

  return (
    taskLists.find((taskList) => taskList.id === lastTaskListId) ??
    taskLists.find((taskList) => taskList.isDefault) ??
    taskLists[0]
  );
}
