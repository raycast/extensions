import { taskContext } from "../ai-context";
import { client } from "../runtime";

type Input = {
  /** View to read. Due includes overdue tasks and today. Upcoming is after today. Defaults to due. */
  view?: "due" | "upcoming" | "inbox" | "all";
  /** Optional text to match in a task title or project name. */
  query?: string;
};

/** Read open tasks the user makes available to AI. Returns up to 40 tasks and the total matching count. */
export default async function findTasks({ view = "due", query }: Input) {
  const api = await client();
  const [account, tasks, projects] = await Promise.all([
    api.account(),
    api.tasks(),
    api.projects(),
  ]);
  return taskContext(tasks, projects, account, { filter: view, query });
}
