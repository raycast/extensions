import fs from "fs";
import { type ContinueMode, continueArgs, continueMessages } from "@/lib/cli";
import { type Settings, type ThinkingLevel, getSettings } from "@/lib/preferences";
import { assertAllowedFolder } from "@/lib/projects";
import { launchRun } from "@/lib/runs/launch";
import type { LaunchSpec } from "@/lib/runs/launch";
import { runFiles } from "@/lib/runs/store";
import type { ContinuedMarker, GoalState, RunKind, RunLink, RunView } from "@/lib/runs/types";
import { type SessionInfo, readSessionFile, sessionFileFor, sessionIsHeld, sessionModel } from "@/lib/sessions";
import { writeJsonAtomic } from "@/lib/fs-utils";

export class ContinueError extends Error {}

/** A stopped session to continue: read from its file, with the run that left it when there is one. */
export interface ContinueTarget {
  sessionFile: string;
  sessionId: string;
  cwd: string;
  /** The goal's last state in the session file, which is newer than any run's record of it. */
  goal: GoalState | null;
  title: string;
  run?: RunView;
}

/**
 * What the user chose in the Continue form; Auto-Continue leaves everything to the defaults. A thinking
 * left out keeps the stopped run's effort, while "default" asks for the Default Reasoning Effort preference.
 */
export interface ContinueChoice {
  message?: string;
  tokenBudget?: number;
  thinking?: ThinkingLevel | "default";
}

/** A run can be continued once it stopped, reported its session, and no other run continues it yet. */
export function canContinue(run: RunView): boolean {
  return !run.isActive && Boolean(run.state?.sessionId) && !run.continuedBy;
}

export async function targetForRun(run: RunView): Promise<ContinueTarget> {
  const sessionId = run.state?.sessionId;
  if (!sessionId) throw new ContinueError("This run never reported its session, so there is nothing to continue.");
  const sessionFile = await sessionFileFor(sessionId);
  const session = await readSessionFile(sessionFile);
  if (!session) throw new ContinueError(`Session file not found: ${sessionFile}`);
  return {
    sessionFile,
    sessionId,
    cwd: run.state?.sessionCwd || session.cwd || run.meta.cwd,
    goal: session.goal ?? run.state?.goal ?? null,
    title: run.meta.objective,
    run,
  };
}

export function targetForSession(session: SessionInfo): ContinueTarget {
  return {
    sessionFile: session.file,
    sessionId: session.id,
    cwd: session.cwd,
    goal: session.goal,
    title: session.goal?.objective ?? session.title,
  };
}

/** How the target goes on: from its goal's state, except an autonomous run, which continues with its gates. */
export function modeFor(target: ContinueTarget): ContinueMode {
  if (target.run?.meta.kind === "autonomous") return "continue";
  switch (target.goal?.objective ? target.goal.status : undefined) {
    case "blocked":
      return "reply";
    case "paused":
      return "resume";
    case "error":
    case "budget_limited":
      return "restart";
    case "active":
      return "continue";
    default:
      return "followUp";
  }
}

/**
 * The budget a restarted goal gets: what the stopped goal had left after an error, or its whole budget
 * again once it ran out; the Goal Token Budget preference when the goal had none.
 */
export function restartBudget(goal: GoalState | null, settings: Settings): number {
  const budget = goal?.tokenBudget;
  if (!budget) return settings.goalTokenBudget;
  const left = budget - (goal?.tokensUsed ?? 0);
  return goal?.status === "error" && left >= 1 ? left : budget;
}

function kindFor(target: ContinueTarget, mode: ContinueMode): RunKind {
  if (mode === "followUp") return "ask";
  if (target.run?.meta.kind === "autonomous") return "autonomous";
  return "goal";
}

function linkFor(target: ContinueTarget, auto: boolean): RunLink {
  const previous = target.run?.meta.continues;
  return {
    sessionId: target.sessionId,
    runId: target.run?.meta.id,
    auto,
    attempt: auto ? (previous?.auto ? previous.attempt : 0) + 1 : 0,
  };
}

/** The launch a continuation makes, before the folder and the session are checked. */
export async function continueSpec(
  target: ContinueTarget,
  choice: ContinueChoice,
  options: { auto: boolean; cwd?: string; settings?: Settings },
): Promise<LaunchSpec> {
  const settings = options.settings ?? getSettings();
  const cwd = options.cwd ?? target.cwd;
  const mode = modeFor(target);
  const kind = kindFor(target, mode);
  const run = target.run;
  // Without --model, Unharnessed would resume on its default model rather than the session's.
  const model = (await sessionModel(target.sessionFile)) ?? run?.meta.model;
  const thinking =
    choice.thinking === "default"
      ? settings.defaultThinking
      : (choice.thinking ?? (run?.meta.thinking as ThinkingLevel | undefined) ?? settings.defaultThinking);
  const objective = target.goal?.objective ?? run?.meta.objective ?? target.title;
  const tokenBudget = mode === "restart" ? (choice.tokenBudget ?? restartBudget(target.goal, settings)) : undefined;
  const autonomous =
    run?.meta.kind === "autonomous" ? { gates: run.meta.gates ?? [], limits: run.meta.limits ?? {} } : undefined;
  const args = continueArgs({
    cwd,
    model,
    thinking,
    backgroundWaitMs: kind === "ask" ? undefined : settings.backgroundWaitMs,
    sessionFile: target.sessionFile,
    mode,
    message: choice.message,
    objective,
    tokenBudget,
    autonomous,
  });

  let startGoal: GoalState | undefined;
  if (kind === "goal" && target.goal?.objective) {
    startGoal =
      mode === "restart"
        ? { active: true, status: "active", objective, tokenBudget, tokensUsed: 0 }
        : { ...target.goal, active: true, status: "active" };
  }

  return {
    kind,
    cwd,
    objective: kind === "ask" ? choice.message?.trim() || objective : objective,
    tokenBudget: startGoal?.tokenBudget,
    gates: autonomous?.gates,
    limits: autonomous?.limits,
    model,
    thinking,
    args,
    continues: linkFor(target, options.auto),
    startGoal,
  };
}

/** The messages a continuation will send, for the confirmation. */
export function previewMessages(target: ContinueTarget, choice: ContinueChoice, settings = getSettings()): string[] {
  const mode = modeFor(target);
  return continueMessages({
    mode,
    message: choice.message,
    objective: target.goal?.objective ?? target.run?.meta.objective ?? target.title,
    tokenBudget: mode === "restart" ? (choice.tokenBudget ?? restartBudget(target.goal, settings)) : undefined,
  });
}

/**
 * Whether the session's goal is still the one the target was read with: same goal, same state. A session
 * that shows no goal now settles nothing (the target may hold the run's record of it), so it passes.
 */
function goalUnchanged(current: GoalState | null, read: GoalState | null): boolean {
  if (!current) return true;
  if (!read) return false;
  return current.goalId === read.goalId && current.objective === read.objective && current.status === read.status;
}

/** Claims the stopped run for one continuation: a second claim, from the form or Auto-Continue, fails. */
async function claim(run: RunView, auto: boolean): Promise<void> {
  const marker: ContinuedMarker = { at: new Date().toISOString(), auto };
  try {
    await fs.promises.writeFile(runFiles.continued(run.dir), JSON.stringify(marker, null, 2), { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new ContinueError("Another run already continues this one.");
    }
    throw error;
  }
}

/**
 * Starts a run that resumes the target's session in the background, under the supervisor, as Start Goal
 * does. The folder must be allowed and no live process may hold the session.
 */
export async function continueSession(
  target: ContinueTarget,
  choice: ContinueChoice,
  options: { auto: boolean } = { auto: false },
): Promise<RunView> {
  const cwd = await assertAllowedFolder(target.cwd);
  if (!fs.existsSync(target.sessionFile)) throw new ContinueError(`Session file not found: ${target.sessionFile}`);
  if (await sessionIsHeld(target.sessionFile)) {
    throw new ContinueError("An Unharnessed process still holds this session. Stop it, or wait until it ends.");
  }
  // The goal may have moved on since the target was read (completed in a terminal, for example): the
  // messages chosen for its old state could then restart finished work.
  const current = await readSessionFile(target.sessionFile);
  if (!goalUnchanged(current?.goal ?? null, target.goal)) {
    throw new ContinueError(
      `The session's goal changed since this was opened${current?.goal?.status ? ` (now ${current.goal.status})` : ""}. Open Continue again to review what is sent.`,
    );
  }
  const spec = await continueSpec(target, choice, { auto: options.auto, cwd });
  const run = target.run;
  if (run) await claim(run, options.auto);
  let started: RunView;
  try {
    started = await launchRun(spec);
  } catch (error) {
    // Nothing started: the run can be continued again.
    if (run) await fs.promises.rm(runFiles.continued(run.dir), { force: true }).catch(() => undefined);
    throw error;
  }
  // The claim stays even if the link can't be written: the continuation is already running.
  if (run) {
    const marker: ContinuedMarker = { at: started.meta.createdAt, auto: options.auto, runId: started.meta.id };
    await writeJsonAtomic(runFiles.continued(run.dir), marker).catch(() => undefined);
  }
  return started;
}
