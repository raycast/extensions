import { summarizeRun } from "@/lib/run-summary";
import { readActivity } from "@/lib/runs/activity";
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
  const summary = summarizeRun(run, true);
  if (!run.isActive) return summary;
  // An agent may work for hours without writing a message: say what it is doing now.
  const activity = await readActivity(run.dir);
  return {
    ...summary,
    currentTool: activity.currentTool
      ? {
          name: activity.currentTool.name,
          command: activity.currentTool.summary,
          startedAt: activity.currentTool.startedAt?.toISOString(),
        }
      : undefined,
    latestThinking: activity.latestThinking ?? undefined,
    lastActivityAt: activity.lastEventAt?.toISOString(),
  };
}
