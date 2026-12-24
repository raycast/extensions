import type { Settings, ThinkingLevel } from "@/lib/preferences";

export class InputError extends Error {}

export interface CommonOptions {
  cwd: string;
  model?: string;
  thinking?: ThinkingLevel;
  /** How long a quota park may wait for the provider's reset (`--background-wait-ms`). */
  backgroundWaitMs?: number;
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
  if (options.backgroundWaitMs) args.push("--background-wait-ms", String(options.backgroundWaitMs));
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
  return [...commonArgs(options), ...autonomousFlags(options.gates, options.limits), "--", objective];
}

/** `--autonomous` with its gates and limits, shared by a new autonomous run and its continuation. */
function autonomousFlags(gates: string[], limits: AutonomousLimits): string[] {
  const args = ["--autonomous"];
  for (const gate of gates) args.push("--autonomous-gate", checkValue("Gate command", gate));
  const push = (flag: string, value: number | undefined) => {
    if (value !== undefined) args.push(flag, String(value));
  };
  push("--autonomous-max-continuations", limits.maxContinuations);
  push("--autonomous-max-turns", limits.maxTurns);
  push("--autonomous-max-tokens", limits.maxTokens);
  push("--autonomous-timeout-ms", limits.timeoutMinutes && limits.timeoutMinutes * 60_000);
  push("--autonomous-gate-retries", limits.gateRetries);
  push("--autonomous-gate-timeout-ms", limits.gateTimeoutMinutes && limits.gateTimeoutMinutes * 60_000);
  return args;
}

/**
 * How a stopped session goes on, from its goal's last state:
 * - `reply`: the goal is blocked on a question; the user's answer, then `/goal resume`.
 * - `resume`: the goal is paused; `/goal resume`, after an optional message.
 * - `restart`: the goal ended in error or used its budget; `/goal resume` cannot revive it, so
 *   `/goal --budget N <objective>` starts it again in the same session, its history kept.
 * - `continue`: the goal is still active (its process stopped), or an autonomous run; a message.
 * - `followUp`: no goal to continue; a new message.
 */
export type ContinueMode = "reply" | "resume" | "restart" | "continue" | "followUp";

export interface ContinueOptions extends CommonOptions {
  /** The session file: a path, since print mode refuses an id that belongs to another folder. */
  sessionFile: string;
  mode: ContinueMode;
  /** What the user writes: required for `reply` and `followUp`, optional otherwise. */
  message?: string;
  /** For `restart`: the goal's objective and its new budget. */
  objective?: string;
  tokenBudget?: number;
  /** For an autonomous run: its gates and limits, passed again. */
  autonomous?: { gates: string[]; limits: AutonomousLimits };
}

/** The messages a continuation sends, in order: the user's words first, then the goal command. */
export function continueMessages(options: Pick<ContinueOptions, "mode" | "message" | "objective" | "tokenBudget">) {
  const text = options.message?.trim() ?? "";
  const message = text ? checkPrompt("Message", text) : undefined;
  const messages = message ? [message] : [];
  switch (options.mode) {
    case "reply":
      if (!message) throw new InputError("Answer the agent's question to unblock the goal.");
      return [...messages, "/goal resume"];
    case "resume":
      return [...messages, "/goal resume"];
    case "restart": {
      // One line: the goal command takes the rest of its line as the objective.
      const objective = checkValue("Objective", (options.objective ?? "").replace(/\s+/g, " "));
      const budget = options.tokenBudget;
      if (!budget || !Number.isSafeInteger(budget) || budget < 1)
        throw new InputError("Token budget must be at least 1.");
      return [...messages, `/goal --budget ${budget} ${objective}`];
    }
    case "continue":
      return [message ?? "Continue."];
    case "followUp":
      if (!message) throw new InputError("Write the message to send.");
      return messages;
  }
}

/** `-p` over a saved session (`-r <file>`): the same headless JSON run as a new one, on the session's history. */
export function continueArgs(options: ContinueOptions): string[] {
  if (!options.sessionFile.trim()) throw new InputError("The session file is unknown.");
  const flags = options.autonomous ? autonomousFlags(options.autonomous.gates, options.autonomous.limits) : [];
  return [...commonArgs(options), ...flags, "-r", options.sessionFile, "--", ...continueMessages(options)];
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
