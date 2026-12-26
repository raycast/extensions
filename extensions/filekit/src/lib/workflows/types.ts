import type { PathFormat } from "../actions/paths";
import type { FileFilter } from "../filter/filter";
import type { RenameRules } from "../rename/plan";
import type { SyncMode } from "../sync/plan";

export type ErrorPolicy = "stop" | "skip" | "retry";

interface StepCommon {
  /** Only items matching this run through the step; the rest pass to the next step unchanged. */
  when?: FileFilter;
  onError?: ErrorPolicy;
}

export type WorkflowStep = StepCommon &
  (
    | { type: "filter"; filter: FileFilter }
    | { type: "convert"; conversionId: string; maxDimension?: number; parallel?: boolean }
    | { type: "rename"; rules: RenameRules }
    | { type: "compress"; name?: string }
    | { type: "copy"; destination: string }
    | { type: "move"; destination: string }
    | { type: "organize"; ruleId: string }
    | { type: "formatData" }
    | { type: "checksum" }
    | { type: "tree" }
    | { type: "copyPaths"; format: PathFormat }
    | { type: "review" }
    | { type: "trash" }
    | { type: "sync"; destination: string; mode: SyncMode }
    /** `from: "clipboard"` saves what's on the clipboard instead of `content`. */
    | { type: "createFile"; name: string; content?: string; from?: "clipboard" }
  );

export type StepType = WorkflowStep["type"];

export interface WorkflowInput {
  /** Used as {input.key} in names and destinations. */
  key: string;
  label: string;
  defaultValue: string;
}

export interface Workflow {
  id: string;
  name: string;
  steps: WorkflowStep[];
  /** Remove files made by one step and consumed by a later convert or compress step. */
  removeIntermediates: boolean;
  inputs: WorkflowInput[];
}

export const MAX_STEPS = 20;
/** Longest starter content a Create File step can hold, in characters. */
export const MAX_CREATE_CONTENT = 64 * 1024;

/** Steps that delete or move files away; running them needs an explicit approval. */
export function isDestructive(step: WorkflowStep): boolean {
  return step.type === "trash";
}

export function isRelocatingStep(step: WorkflowStep): boolean {
  return step.type === "move" || step.type === "review" || step.type === "organize" || step.type === "trash";
}
