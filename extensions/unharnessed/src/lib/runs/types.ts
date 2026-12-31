import type { ProcessIdentity } from "@/lib/process";

export type RunKind = "goal" | "autonomous" | "ask";

export type GoalStatus = "idle" | "active" | "paused" | "blocked" | "budget_limited" | "complete" | "error";

export interface GoalState {
  active?: boolean;
  status?: GoalStatus;
  goalId?: string;
  objective?: string;
  tokenBudget?: number;
  tokensUsed?: number;
  timeUsedSeconds?: number;
  continuationsUsed?: number;
  createdAt?: number;
  updatedAt?: number;
  lastReason?: string;
  lastError?: string;
}

/** What a continuation run picks up: the session it resumes, and the run it continues when there is one. */
export interface RunLink {
  sessionId: string;
  /** The run continued, when the continuation started from a run rather than a saved session. */
  runId?: string;
  /** Started by Auto-Continue rather than by the user. */
  auto: boolean;
  /** How many automatic continuations in a row this one makes; 0 when the user started it. */
  attempt: number;
}

/** Written by the extension in a run's folder when another run continues it. */
export interface ContinuedMarker {
  at: string;
  auto: boolean;
  /** Missing while the continuation is being started. */
  runId?: string;
}

/** Written once by the extension when the run starts. */
export interface RunMeta {
  version: 1;
  id: string;
  kind: RunKind;
  createdAt: string;
  cwd: string;
  objective: string;
  tokenBudget?: number;
  gates?: string[];
  limits?: Record<string, number | undefined>;
  model?: string;
  thinking?: string;
  binary: string;
  args: string[];
  /** The supervisor's pid, or Unharnessed's own when the run is unsupervised. */
  pid: number;
  /** Guards against pid reuse when checking or stopping the process. */
  identity?: ProcessIdentity;
  supervised: boolean;
  /** Set when this run continues a stopped run or a saved session. */
  continues?: RunLink;
  /** The goal as the continuation found it, shown until the run reports its own. */
  startGoal?: GoalState;
}

/** Written by the supervisor (or rebuilt from events.jsonl for an unsupervised run). */
export interface RunState {
  version: 1;
  supervised: boolean;
  supervisorPid: number | null;
  childPid: number | null;
  startedAt: string | null;
  heartbeatAt: string | null;
  sessionId: string | null;
  sessionCwd: string | null;
  goal: GoalState | null;
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number; cost: number };
  assistantMessages: number;
  lastAssistantText: string | null;
  lastStopReason: string | null;
  lastError: string | null;
  model: string | null;
  compactions: number;
  eventCount: number;
  exit: { code: number | null; signal: string | null; endedAt: string; spawnError?: string | null } | null;
}

export type RunStatus =
  | "starting"
  | "running"
  | "complete"
  | "blocked"
  | "budget_limited"
  | "error"
  | "failed"
  | "killed"
  | "finished"
  | "lost";

export interface RunView {
  meta: RunMeta;
  state: RunState | null;
  killedAt: string | null;
  status: RunStatus;
  isActive: boolean;
  /** Goal state as reported, or synthesized from the launch while no goal_update has arrived yet. */
  goal: GoalState | null;
  stderrTail: string;
  /** The run that continues this one, if any. */
  continuedBy: ContinuedMarker | null;
  /**
   * When the run stopped short but its goal was completed afterwards in the same session (resumed in a
   * terminal, for example): the time the goal completed. The run then reads as complete.
   */
  completedLater: Date | null;
  startedAt: Date;
  endedAt: Date | null;
  dir: string;
}
