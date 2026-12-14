import { AI, environment, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { DateTime } from "luxon";
import { TaskRoot } from "./taskRoot";
import {
  buildProjectContext,
  buildPrompt,
  DraftTask,
  parseAIResponse,
  ParseResult,
  ProjectContext,
  applyWaitingDefault,
} from "./ramble.service";
import { getTaskSettings, loadProjects, loadTasks, TaskSettings } from "./taskSettings";
import { followUpDate, toISO } from "./tasks.service";

export async function loadProjectContext(root: TaskRoot, settings: TaskSettings): Promise<ProjectContext[]> {
  const [projects, tasks] = await Promise.all([loadProjects(root, settings), loadTasks(root, settings)]);
  return buildProjectContext(projects, tasks, settings.position);
}

export function canUseAI(): boolean {
  return environment.canAccess(AI);
}

function selectedModel(): AI.Model | undefined {
  const { aiModel } = getPreferenceValues<Preferences.RambleCommand>();
  return aiModel && aiModel !== "default" ? (aiModel as AI.Model) : undefined;
}

async function ask(prompt: string): Promise<string> {
  const model = selectedModel();
  if (!model) return AI.ask(prompt, { creativity: "low" });
  try {
    return await AI.ask(prompt, { creativity: "low", model });
  } catch (error) {
    // Model may not be on the user's plan; Raycast's default still works. Say so, so a silent fallback is visible.
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`AI model ${model} failed, using Raycast default: ${reason}`);
    const answer = await AI.ask(prompt, { creativity: "low" });
    await showToast({
      style: Toast.Style.Failure,
      title: `${model} unavailable; used Raycast's default model`,
      message: reason,
    });
    return answer;
  }
}

/** Turns a ramble into drafts, or revises existing drafts when `drafts` is given. */
export async function askForDrafts(
  text: string,
  projects: ProjectContext[],
  drafts?: DraftTask[]
): Promise<ParseResult> {
  const answer = await ask(buildPrompt({ text, projects, now: DateTime.now(), drafts }));
  const result = parseAIResponse(answer, projects, drafts);
  const days = getTaskSettings().waitingFollowUpDays;
  const followUp = days ? toISO(followUpDate(days)) : undefined;
  return { ...result, tasks: applyWaitingDefault(result.tasks, followUp, drafts) };
}
