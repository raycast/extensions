import type { Tool } from "@raycast/api";
import { autonomousArgs } from "@/lib/cli";
import { getDefaultModel } from "@/lib/default-model";
import { getSettings } from "@/lib/preferences";
import { resolveProject } from "@/lib/projects";
import { launchRun } from "@/lib/runs/launch";
import type { LaunchSpec } from "@/lib/runs/launch";
import { confirmationLines } from "@/lib/start";

type Input = {
  /** The project folder: its name as the user said it (for example "klef") or an absolute path. */
  project: string;
  /** What the run must achieve, in the user's words. */
  objective: string;
  /** Shell commands that must all pass for the run to end, for example ["npm test", "npm run lint"]. */
  gates: string[];
  /** Maximum assistant turns. Only pass it when the user gives one. */
  maxTurns?: number;
  /** Maximum tokens for the whole run. Only pass it when the user gives one. */
  maxTokens?: number;
  /** Model id or provider/id. Only pass it when the user names a model; the default model applies otherwise. */
  model?: string;
};

function positive(value: number | undefined): number | undefined {
  return value && Number.isSafeInteger(value) && value >= 1 ? value : undefined;
}

async function prepare(input: Input): Promise<LaunchSpec> {
  const settings = getSettings();
  const cwd = await resolveProject(input.project);
  const objective = input.objective.trim();
  const gates = (input.gates ?? []).map((gate) => gate.trim()).filter(Boolean);
  if (gates.length === 0) throw new Error("An autonomous run needs at least one gate command.");
  const model = input.model?.trim() || (await getDefaultModel());
  const thinking = settings.defaultThinking;
  const limits = { maxTurns: positive(input.maxTurns), maxTokens: positive(input.maxTokens) };
  return {
    kind: "autonomous",
    cwd,
    objective,
    gates,
    limits,
    model,
    thinking,
    args: autonomousArgs({
      cwd,
      objective,
      gates,
      model,
      thinking,
      limits,
      backgroundWaitMs: settings.backgroundWaitMs,
    }),
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const spec = await prepare(input);
  return {
    message: "Start an autonomous Unharnessed run? It runs commands in this folder, gates included, without asking.",
    info: confirmationLines(spec),
  };
};

/** Starts an autonomous run in the background and returns its run id at once. */
export default async function tool(input: Input) {
  const run = await launchRun(await prepare(input));
  return {
    runId: run.meta.id,
    folder: run.meta.cwd,
    status: run.status,
    gates: run.meta.gates,
    note: "The run continues until every gate passes or a limit is hit. Use get-run-status with this runId to follow it.",
  };
}
