import { lstat } from "node:fs/promises";
import { expandHome } from "../finder/context";
import type { OrganizeRule } from "../organize/types";
import { describeStep } from "./engine";
import { isDestructive, type Workflow, type WorkflowStep } from "./types";
import { expandVariables, referencedInputs } from "./variables";

export type IssueLevel = "error" | "warning";

export interface WorkflowIssue {
  step?: number;
  level: IssueLevel;
  message: string;
}

function texts(step: WorkflowStep): string[] {
  switch (step.type) {
    case "rename":
      return [step.rules.template, step.rules.prefix, step.rules.suffix, step.rules.replace];
    case "copy":
    case "move":
    case "sync":
      return [step.destination];
    case "createFile":
      return [step.name, step.content ?? ""];
    case "compress":
      return step.name ? [step.name] : [];
    default:
      return [];
  }
}

/** Checks a workflow before it runs: missing rules, undefined inputs, unusual orders and destructive steps. */
export async function checkWorkflow(workflow: Workflow, rules: readonly OrganizeRule[]): Promise<WorkflowIssue[]> {
  const issues: WorkflowIssue[] = [];
  if (workflow.steps.length === 0) issues.push({ level: "error", message: "Add at least one step" });
  const keys = new Set(workflow.inputs.map((i) => i.key));
  let relocatedAway = false;
  let synced = false;
  for (const [i, step] of workflow.steps.entries()) {
    const n = i + 1;
    for (const key of texts(step).flatMap(referencedInputs)) {
      if (!keys.has(key))
        issues.push({
          step: i,
          level: "error",
          message: `Step ${n} uses {input.${key}}, which isn't defined in the workflow's inputs`,
        });
    }
    if (step.type === "organize" && !rules.some((r) => r.id === step.ruleId)) {
      issues.push({ step: i, level: "error", message: `Step ${n}: its organize rule no longer exists` });
    }
    if (step.type === "copy" || step.type === "move") {
      const base = expandHome(
        expandVariables(step.destination, Object.fromEntries(workflow.inputs.map((x) => [x.key, x.defaultValue]))),
      );
      const parent = base.split("/").slice(0, -1).join("/") || "/";
      const ok = await lstat(base).then(
        () => true,
        () =>
          lstat(parent).then(
            () => true,
            () => false,
          ),
      );
      if (!ok)
        issues.push({
          step: i,
          level: "warning",
          message: `Step ${n}: ${step.destination} doesn't exist yet; it will be created`,
        });
    }
    if (step.type === "sync" && step.mode === "mirror")
      issues.push({
        step: i,
        level: "warning",
        message: `Step ${n} mirrors: items missing from the source are moved into “.FileKit Versions” in the destination`,
      });
    if (isDestructive(step))
      issues.push({
        step: i,
        level: "warning",
        message: `Step ${n} moves files to the Trash. FileKit's Undo can't restore those`,
      });
    if (relocatedAway && step.type === "trash")
      issues.push({ step: i, level: "warning", message: `Step ${n} trashes files an earlier step already moved` });
    if (synced && step.type === "trash")
      issues.push({ step: i, level: "warning", message: `Step ${n} trashes the copies an earlier Sync step made` });
    if (step.type === "sync") synced = true;
    if (step.type === "move" || step.type === "review" || step.type === "trash") relocatedAway = true;
    if (step.type === "filter" && i === workflow.steps.length - 1) {
      issues.push({
        step: i,
        level: "warning",
        message: `Step ${n} (${describeStep(step)}) is last, so it has no effect`,
      });
    }
  }
  return issues;
}
