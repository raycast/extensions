import { Color, Icon } from "@raycast/api";
import type { Image } from "@raycast/api";
import path from "path";
import type { RunKind, RunStatus, RunView } from "@/lib/runs/types";

export const STATUS_LABEL: Record<RunStatus, string> = {
  starting: "Starting",
  running: "Running",
  complete: "Complete",
  blocked: "Blocked",
  budget_limited: "Budget Limited",
  error: "Error",
  failed: "Failed",
  killed: "Stopped",
  finished: "Finished",
  lost: "Lost",
};

const STATUS_COLOR: Record<RunStatus, Color> = {
  starting: Color.Blue,
  running: Color.Blue,
  complete: Color.Green,
  blocked: Color.Orange,
  budget_limited: Color.Yellow,
  error: Color.Red,
  failed: Color.Red,
  killed: Color.SecondaryText,
  finished: Color.SecondaryText,
  lost: Color.Magenta,
};

const STATUS_ICON: Record<RunStatus, Icon> = {
  starting: Icon.CircleProgress25,
  running: Icon.CircleProgress50,
  complete: Icon.CheckCircle,
  blocked: Icon.Pause,
  budget_limited: Icon.Coins,
  error: Icon.XMarkCircle,
  failed: Icon.XMarkCircle,
  killed: Icon.Stop,
  finished: Icon.Circle,
  lost: Icon.QuestionMarkCircle,
};

export const KIND_LABEL: Record<RunKind, string> = {
  goal: "Goal",
  autonomous: "Autonomous",
  ask: "Ask",
};

/** Green while there is room, then yellow and red as a budget nears its limit. */
export function budgetColor(fraction: number): Color {
  if (fraction >= 0.9) return Color.Red;
  if (fraction >= 0.75) return Color.Yellow;
  return Color.Green;
}

export function statusColor(status: RunStatus): Color {
  return STATUS_COLOR[status];
}

export function statusIcon(status: RunStatus): Image.ImageLike {
  return { source: STATUS_ICON[status], tintColor: STATUS_COLOR[status] };
}

export function formatTokens(value: number | undefined | null): string {
  const count = value ?? 0;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(count >= 100_000 ? 0 : 1)}K`;
  return String(count);
}

export function formatCost(value: number | undefined | null): string {
  const cost = value ?? 0;
  if (cost === 0) return "$0";
  return cost < 0.01 ? "<$0.01" : `$${cost.toFixed(2)}`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

/** A coarser duration for tight spaces such as the menu bar: "45s", "12m", "1h 5m". */
export function formatShortDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/** How long ago something happened, coarse enough for a widget: "45s ago", "12m ago", "3h ago", "2d ago". */
export function formatAgo(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return `${Math.max(0, Math.round(ms / 1000))}s ago`;
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function runDuration(run: RunView, now = Date.now()): number {
  return (run.endedAt?.getTime() ?? now) - run.startedAt.getTime();
}

/** Tokens a run used: the goal's own count when there is one, else the sum of reported usage. */
export function runTokens(run: RunView): number {
  if (run.state?.goal?.tokensUsed !== undefined) return run.state.goal.tokensUsed;
  const usage = run.state?.usage;
  return usage ? usage.input + usage.output : 0;
}

export function projectName(run: RunView): string {
  return path.basename(run.meta.cwd);
}

/**
 * How long free text may run in a confirmation alert. Raycast's alert does not scroll, so a long objective
 * would push its buttons off screen.
 */
export const ALERT_TEXT_MAX = 240;

export function oneLine(text: string, max = 90): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** The sentence that best explains why a run stopped, if it did not simply complete. */
export function runReason(run: RunView): string | undefined {
  const goal = run.state?.goal;
  if (run.status === "blocked") return goal?.lastReason ?? run.state?.lastAssistantText ?? undefined;
  if (run.status === "error") return goal?.lastError ?? run.state?.lastError ?? undefined;
  if (run.status === "failed") {
    return run.state?.exit?.spawnError ?? lastLines(run.stderrTail, 3) ?? run.state?.lastError ?? undefined;
  }
  if (run.status === "lost")
    return "The run's process stopped reporting. It may have been killed or the machine restarted.";
  if (run.status === "budget_limited") return "The goal used its whole token budget.";
  return undefined;
}

function lastLines(text: string, count: number): string | undefined {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  return lines.length ? lines.slice(-count).join("\n") : undefined;
}
