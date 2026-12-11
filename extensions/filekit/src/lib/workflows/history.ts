import { randomUUID } from "node:crypto";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";
import type { RunStatus, StepLog } from "./engine";

export interface WorkflowRun {
  id: string;
  workflowId: string;
  workflowName: string;
  startedAt: number;
  finishedAt: number;
  status: RunStatus | "rolled-back";
  inputCount: number;
  outputCount: number;
  steps: StepLog[];
  /** Journal operation ids this run recorded, in order. Rollback undoes them in reverse. */
  operationIds: string[];
  notes: string[];
}

const STATUSES = new Set(["success", "partial", "failed", "cancelled", "rolled-back"]);

function validateRun(v: unknown): WorkflowRun | undefined {
  if (
    !isRecord(v) ||
    typeof v.id !== "string" ||
    typeof v.workflowId !== "string" ||
    typeof v.workflowName !== "string"
  )
    return undefined;
  if (typeof v.startedAt !== "number" || typeof v.finishedAt !== "number" || !STATUSES.has(v.status as string))
    return undefined;
  if (!Array.isArray(v.steps) || !Array.isArray(v.operationIds)) return undefined;
  return {
    id: v.id,
    workflowId: v.workflowId,
    workflowName: v.workflowName,
    startedAt: v.startedAt,
    finishedAt: v.finishedAt,
    status: v.status as WorkflowRun["status"],
    inputCount: typeof v.inputCount === "number" ? v.inputCount : 0,
    outputCount: typeof v.outputCount === "number" ? v.outputCount : 0,
    steps: (v.steps as unknown[]).filter(isRecord).map((s) => ({
      index: Number(s.index) || 0,
      label: String(s.label ?? ""),
      status: (["done", "skipped", "failed", "not-run"].includes(s.status as string)
        ? s.status
        : "not-run") as StepLog["status"],
      inputs: Number(s.inputs) || 0,
      outputs: Number(s.outputs) || 0,
      durationMs: Number(s.durationMs) || 0,
      notes: Array.isArray(s.notes) ? s.notes.map(String).slice(0, 20) : [],
      ...(typeof s.error === "string" ? { error: s.error } : {}),
    })),
    operationIds: (v.operationIds as unknown[]).filter((x): x is string => typeof x === "string"),
    notes: Array.isArray(v.notes) ? v.notes.map(String).slice(0, 50) : [],
  };
}

export const runsSpec: VersionedSpec<WorkflowRun[]> = {
  key: "workflow-runs",
  version: 1,
  fallback: () => [],
  validate: (d) =>
    Array.isArray(d)
      ? d
          .map(validateRun)
          .filter((r): r is WorkflowRun => r !== undefined)
          .slice(0, 50)
      : undefined,
};

export function createRunStore(storage: KeyValueStore) {
  return createVersionedStore(storage, runsSpec);
}

export function newRunId(): string {
  return `run-${randomUUID()}`;
}

/** A Markdown report of one run. */
export function runReport(run: WorkflowRun): string {
  const icon = { done: "✓", skipped: "↷", failed: "✗", "not-run": "·" };
  return [
    `# ${run.workflowName}`,
    "",
    `**${run.status}** · ${new Date(run.startedAt).toLocaleString()} · ${((run.finishedAt - run.startedAt) / 1000).toFixed(1)} s · ${run.inputCount} in → ${run.outputCount} out`,
    "",
    "| | Step | In | Out | Time | Notes |",
    "| --- | --- | ---: | ---: | ---: | --- |",
    ...run.steps.map(
      (s) =>
        `| ${icon[s.status]} | ${s.label.replace(/\|/g, "\\|")} | ${s.inputs} | ${s.outputs} | ${(s.durationMs / 1000).toFixed(1)} s | ${[...(s.error ? [`**${s.error}**`] : []), ...s.notes].join("; ").replace(/\|/g, "\\|")} |`,
    ),
  ].join("\n");
}
