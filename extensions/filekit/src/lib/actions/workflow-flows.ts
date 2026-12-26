import { Clipboard, environment, showToast, Toast, trash } from "@raycast/api";
import { readClipboardFile } from "../clipboard/content";
import { capabilities } from "./convert-flows";
import { conflictHandlers, journalFor } from "../create-flow";
import { createRuleStore, PRESET_RULES } from "../organize/rules";
import { undoOperation } from "../operations/undo";
import type { Preferences } from "../prefs";
import { raycastStorage } from "../storage/kv";
import { describeStep, runWorkflow, type StepRecord, type WorkflowResult } from "../workflows/engine";
import { createRunStore, newRunId, type WorkflowRun } from "../workflows/history";
import { createSyncOriginStore, withOrigin } from "../workflows/sync-origins";
import type { Workflow } from "../workflows/types";
import { reviewFolder } from "./organize-flows";
import { join } from "node:path";

export async function allRules() {
  return [...(await createRuleStore(raycastStorage).read()), ...PRESET_RULES];
}

/**
 * Runs a workflow on paths with live progress. Each step's operations are journaled as they happen,
 * so Undo and Roll Back work even after a failure. The run is saved to the run history.
 */
export async function executeWorkflow(
  paths: string[],
  workflow: Workflow,
  inputs: Record<string, string>,
  prefs: Preferences,
  /** Background runs: no toast, and name clashes always keep both (nobody can be asked). */
  options: { quiet?: boolean; trigger?: string } = {},
): Promise<{ result: WorkflowResult; run: WorkflowRun }> {
  const controller = new AbortController();
  const toast = options.quiet
    ? undefined
    : await showToast({
        style: Toast.Style.Animated,
        title: `${workflow.name}…`,
        primaryAction: { title: "Cancel", onAction: () => controller.abort() },
      });
  const journal = journalFor(prefs);
  const origins = createSyncOriginStore(raycastStorage);
  const operationIds: string[] = [];
  const startedAt = Date.now();
  const result = await runWorkflow(paths, workflow, {
    caps: await capabilities(prefs),
    handlers: options.quiet ? { ...conflictHandlers(prefs), policy: "keep-both" } : conflictHandlers(prefs),
    quality: prefs.quality,
    signal: controller.signal,
    rules: await allRules(),
    backupRoot: join(environment.supportPath, "backups"),
    reviewDir: () => reviewFolder(),
    trash: (p) => trash(p),
    copyText: (t) => Clipboard.copy(t),
    // Background and AI runs never save the clipboard: nobody chose what's on it for that.
    readClipboard: options.quiet ? undefined : readClipboardFile,
    origins: {
      read: () => origins.read(),
      remember: (dest, source) => origins.update((o) => withOrigin(o, dest, source)),
    },
    inputs,
    onStep: (i, step) => {
      if (toast) toast.message = `Step ${i + 1} of ${workflow.steps.length}: ${describeStep(step)}`;
    },
    onRecords: async (records: StepRecord[]) => {
      for (const r of records) {
        const op = await journal.record({
          type: r.type,
          label: r.label,
          items: r.items,
          createdFolders: r.createdFolders,
        });
        if (op) operationIds.push(op.id);
      }
    },
  });
  await toast?.hide();
  const run: WorkflowRun = {
    id: newRunId(),
    workflowId: workflow.id,
    workflowName: workflow.name,
    startedAt,
    finishedAt: Date.now(),
    status: result.status,
    inputCount: paths.length,
    outputCount: result.paths.length,
    steps: result.logs,
    operationIds,
    notes: [...(options.trigger ? [options.trigger] : []), ...result.notes].slice(0, 50),
  };
  await createRunStore(raycastStorage).update((runs) => [run, ...runs].slice(0, 50));
  return { result, run };
}

/** Undoes everything a run did, newest first. Items changed since are left alone and reported. */
export async function rollbackRun(
  run: WorkflowRun,
  prefs: Preferences,
): Promise<{ undone: number; refused: string[] }> {
  const journal = journalFor(prefs);
  let undone = 0;
  const refused: string[] = [];
  for (const id of [...run.operationIds].reverse()) {
    const op = await journal.get(id);
    if (!op || op.status === "undone") continue;
    const r = await undoOperation(op, (p) => trash(p));
    await journal.setStatus(op.id, r.status);
    if (r.status === "undone") undone += 1;
    else refused.push(r.summary);
  }
  await createRunStore(raycastStorage).update((runs) =>
    runs.map((x) => (x.id === run.id ? { ...x, status: refused.length ? x.status : "rolled-back" } : x)),
  );
  return { undone, refused };
}
