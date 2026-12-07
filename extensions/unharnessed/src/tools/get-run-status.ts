import { summarizeRun } from "@/lib/run-summary";
import { findRun } from "@/lib/runs/store";

type Input = {
  /** The run id returned by start-goal or start-autonomous-run. */
  runId?: string;
  /** A project folder name, to get the latest run in that project when no runId is known. */
  project?: string;
};

/** Returns the status of one run: by id, else the latest run of a project, else the latest run. */
export default async function tool(input: Input) {
  const run = await findRun({ runId: input.runId, project: input.project });
  if (!run) {
    throw new Error(
      input.runId
        ? `No run with id ${input.runId}.`
        : input.project
          ? `No run found for project "${input.project}".`
          : "No runs yet.",
    );
  }
  return summarizeRun(run, true);
}
