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
  startedAt: Date;
  endedAt: Date | null;
  dir: string;
}
