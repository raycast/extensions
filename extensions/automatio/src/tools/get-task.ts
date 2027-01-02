import { getClient } from "../lib/automatio";

type Input = {
  /** The ID of the task, from run-task or list-tasks. */
  taskId: string;
};

export default async function (input: Input) {
  const { status, result, creditsSpent, resultWithheld } = await getClient().getTask(input.taskId);
  return {
    taskId: input.taskId,
    status,
    result,
    creditsSpent,
    ...(resultWithheld ? { note: "Automatio does not hand this result to other apps. It can be read there." } : {}),
  };
}
