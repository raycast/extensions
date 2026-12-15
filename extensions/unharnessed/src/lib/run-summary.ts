import { formatDuration, projectName, runDuration, runReason, runTokens } from "@/lib/format";
import type { RunView } from "@/lib/runs/types";

/** A compact, JSON-friendly description of a run for AI tools. */
export function summarizeRun(run: RunView, detailed = false) {
  const goal = run.goal;
  const summary = {
    runId: run.meta.id,
    kind: run.meta.kind,
    project: projectName(run),
    folder: run.meta.cwd,
    status: run.status,
    objective: run.meta.objective,
    startedAt: run.startedAt.toISOString(),
    endedAt: run.endedAt?.toISOString(),
    duration: formatDuration(runDuration(run)),
    tokens: runTokens(run),
    tokenBudget: goal?.tokenBudget ?? run.meta.tokenBudget,
    costUsd: Number((run.state?.usage.cost ?? 0).toFixed(4)),
    sessionId: run.state?.sessionId ?? undefined,
  };
  if (!detailed) return summary;
  return {
    ...summary,
    goalStatus: goal?.status,
    blockReason: run.status === "blocked" ? runReason(run) : undefined,
    error: ["error", "failed", "lost"].includes(run.status) ? runReason(run) : undefined,
    gates: run.meta.gates,
    model: run.state?.model ?? run.meta.model,
    lastMessage: run.state?.lastAssistantText ?? undefined,
  };
}
