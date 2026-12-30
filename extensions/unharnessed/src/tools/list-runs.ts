import { summarizeRun } from "@/lib/run-summary";
import { listRuns } from "@/lib/runs/store";

type Input = {
  /** Only runs with this status: starting, running, complete, blocked, budget_limited, error, failed, killed, finished or lost. Use "active" for starting and running runs. */
  status?: string;
  /** Maximum number of runs to return, newest first. Defaults to 10. */
  limit?: number;
};

/** Lists runs started from Raycast, newest first. */
export default async function tool(input: Input) {
  const runs = await listRuns();
  const status = input.status?.trim().toLowerCase();
  const filtered = runs.filter((run) => {
    if (!status) return true;
    if (status === "active") return run.isActive;
    return run.status === status;
  });
  const limit = input.limit && input.limit > 0 ? Math.min(input.limit, 50) : 10;
  return filtered.slice(0, limit).map((run) => summarizeRun(run));
}
