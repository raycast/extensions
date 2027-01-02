import { randomUUID } from "node:crypto";
import { FileKitError } from "../errors";
import { hasDangerousKey, isRecord } from "../storage/versioned";
import { validateWorkflow } from "./engine";
import type { Workflow } from "./types";

/** One workflow as a shareable JSON file. */
export function exportWorkflow(workflow: Workflow): string {
  return `${JSON.stringify({ app: "filekit", kind: "workflow", format: 2, workflow }, null, 2)}\n`;
}

/** Reads a shared workflow. It gets a new id, so importing never overwrites one you have. */
export function importWorkflow(text: string): Workflow {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileKitError("not-supported", "That isn't a FileKit workflow", "It isn't valid JSON.");
  }
  if (!isRecord(raw) || hasDangerousKey(raw)) throw new FileKitError("not-supported", "That isn't a FileKit workflow");
  const candidate = raw.kind === "workflow" && isRecord(raw.workflow) ? raw.workflow : raw;
  const workflow = validateWorkflow(isRecord(candidate) ? { ...candidate, id: `workflow-${randomUUID()}` } : candidate);
  if (!workflow) throw new FileKitError("not-supported", "The workflow has unknown or invalid steps");
  return workflow;
}
