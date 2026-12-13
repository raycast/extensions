import type { Settings, ThinkingLevel } from "@/lib/preferences";

export class InputError extends Error {}

export interface CommonOptions {
  cwd: string;
  model?: string;
  thinking?: ThinkingLevel;
}

export interface GoalOptions extends CommonOptions {
  objective: string;
  tokenBudget: number;
}

export interface AutonomousLimits {
  maxContinuations?: number;
  maxTurns?: number;
  maxTokens?: number;
  timeoutMinutes?: number;
  gateRetries?: number;
  gateTimeoutMinutes?: number;
}

export interface AutonomousOptions extends CommonOptions {
  objective: string;
  gates: string[];
  limits: AutonomousLimits;
}

export interface AskOptions extends CommonOptions {
  question: string;
}

/** A prompt starting with "/" runs as a session command (/goal, /compact, /autonomous). */
function checkPrompt(label: string, value: string): string {
  const trimmed = checkValue(label, value);
  if (trimmed.startsWith("/")) throw new InputError(`${label} cannot start with "/".`);
  return trimmed;
}

/** Text passed as a flag value must not look like another flag to the Unharnessed parser. */
function checkValue(label: string, value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new InputError(`${label} is empty.`);
  if (trimmed.startsWith("--")) throw new InputError(`${label} cannot start with "--".`);
  return trimmed;
}

function commonArgs(options: CommonOptions): string[] {
  const args = ["-p", "--mode", "json", "--cwd", options.cwd];
  if (options.model) args.push("--model", checkValue("Model", options.model));
  if (options.thinking) args.push("--thinking", options.thinking);
  return args;
}

export function goalArgs(options: GoalOptions): string[] {
  const objective = checkPrompt("Objective", options.objective);
  return [
    ...commonArgs(options),
    "--goal",
    objective,
    "--goal-token-budget",
    String(options.tokenBudget),
    "--",
    objective,
  ];
}

export function autonomousArgs(options: AutonomousOptions): string[] {
  const objective = checkPrompt("Objective", options.objective);
  const args = [...commonArgs(options), "--autonomous"];
  for (const gate of options.gates) args.push("--autonomous-gate", checkValue("Gate command", gate));
  const { limits } = options;
  const push = (flag: string, value: number | undefined) => {
    if (value !== undefined) args.push(flag, String(value));
  };
  push("--autonomous-max-continuations", limits.maxContinuations);
  push("--autonomous-max-turns", limits.maxTurns);
  push("--autonomous-max-tokens", limits.maxTokens);
  push("--autonomous-timeout-ms", limits.timeoutMinutes && limits.timeoutMinutes * 60_000);
  push("--autonomous-gate-retries", limits.gateRetries);
  push("--autonomous-gate-timeout-ms", limits.gateTimeoutMinutes && limits.gateTimeoutMinutes * 60_000);
  args.push("--", objective);
  return args;
}

export function askArgs(options: AskOptions): string[] {
  const question = options.question.trim();
  if (!question) throw new InputError("Question is empty.");
  if (question.startsWith("/")) throw new InputError('A question cannot start with "/".');
  return [...commonArgs(options), "--", question];
}

/** Splits a multi-line field into gate commands, one per non-empty line. */
export function parseGates(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** The model dropdown's value for "let Unharnessed pick": no `--model` at all. */
export const DEFAULT_MODEL = "default";

/**
 * The model and effort a run uses. The model dropdown's "default" means no `--model`;
 * an omitted effort falls back to the preference.
 */
export function modelAndThinking(
  settings: Settings,
  model?: string,
  thinking?: string,
): Pick<CommonOptions, "model" | "thinking"> {
  const chosenThinking = thinking && thinking !== "default" ? (thinking as ThinkingLevel) : settings.defaultThinking;
  const chosenModel = model === DEFAULT_MODEL ? undefined : model?.trim() || undefined;
  return { model: chosenModel, thinking: chosenThinking };
}
