import { withAccessToken } from "@raycast/utils";
import { updateTask } from "../api";
import { refreshMenuBar } from "../menu-bar-refresh";
import { oauthService } from "../oauth";

type Input = {
  taskId: number;
  completed?: boolean;
};

async function completeTask(input: Input) {
  const task = await updateTask(input.taskId, {
    completedAt: input.completed === false ? null : new Date().toISOString(),
  });

  await refreshMenuBar();

  return { completed: !!task.completedAt, id: task.id, name: task.name };
}

export default withAccessToken(oauthService)(completeTask);
