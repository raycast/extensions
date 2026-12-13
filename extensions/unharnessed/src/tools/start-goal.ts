import type { Tool } from "@raycast/api";
import { goalArgs } from "@/lib/cli";
import { getDefaultModel } from "@/lib/default-model";
import { getSettings } from "@/lib/preferences";
import { resolveProject } from "@/lib/projects";
import { launchRun } from "@/lib/runs/launch";
import type { LaunchSpec } from "@/lib/runs/launch";
import { confirmationLines } from "@/lib/start";

type Input = {
  /** The project folder: its name as the user said it (for example "radarr-raycast") or an absolute path. */
  project: string;
  /** What the goal must achieve, in the user's words. */
  objective: string;
  /** Token budget for the goal. Only pass it when the user gives one; the preference default applies otherwise. */
  tokenBudget?: number;
  /** Model id or provider/id. Only pass it when the user names a model; the default model applies otherwise. */
  model?: string;
};

/** Resolves the input the same way for the confirmation and for the run itself. */
async function prepare(input: Input): Promise<LaunchSpec> {
  const settings = getSettings();
  const cwd = await resolveProject(input.project);
  const objective = input.objective.trim();
  const tokenBudget =
    input.tokenBudget && Number.isSafeInteger(input.tokenBudget) && input.tokenBudget >= 1
      ? input.tokenBudget
      : settings.goalTokenBudget;
  const model = input.model?.trim() || (await getDefaultModel());
  const thinking = settings.defaultThinking;
  return {
    kind: "goal",
    cwd,
    objective,
    tokenBudget,
    model,
    thinking,
    args: goalArgs({ cwd, objective, tokenBudget, model, thinking, backgroundWaitMs: settings.backgroundWaitMs }),
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const spec = await prepare(input);
  return {
    message: "Start an Unharnessed goal? It runs commands in this folder without asking.",
    info: confirmationLines(spec),
  };
};

/** Starts a goal in the background and returns its run id at once. */
export default async function tool(input: Input) {
  const run = await launchRun(await prepare(input));
  return {
    runId: run.meta.id,
    folder: run.meta.cwd,
    status: run.status,
    tokenBudget: run.meta.tokenBudget,
    note: "The goal runs in the background. Use get-run-status with this runId to follow it.",
  };
}
