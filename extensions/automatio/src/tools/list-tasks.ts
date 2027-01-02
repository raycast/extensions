import { getClient } from "../lib/automatio";

type Input = {
  /** How many tasks to return, from 1 to 50. The default is 10. */
  limit?: number;
};

export default async function (input: Input) {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 10), 1), 50);
  const { jobs } = await getClient().listTasks({ limit });
  return {
    tasks: jobs.map(({ jobId, title, status, createdAt }) => ({ taskId: jobId, title, status, createdAt })),
  };
}
