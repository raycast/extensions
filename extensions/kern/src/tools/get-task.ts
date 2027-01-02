import { call } from "../kern";

type Input = {
  /**
   * The task: its number ("482" or "#482"), its link, or its id. Search first when you only know its words.
   */
  task: string;
};

/** Everything about one task: notes, dates, labels, subtasks, reminders, Activity and its link. */
export default async function tool(input: Input) {
  return call("get_task", { id: input.task });
}
