import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Tool } from "@raycast/api";
import { executeWorkflow } from "../lib/actions/workflow-flows";
import { FileKitError } from "../lib/errors";
import { getPrefs } from "../lib/prefs";
import { raycastStorage } from "../lib/storage/kv";
import { toolFolder } from "../lib/tools/common";
import { createWorkflowStore, describeStep } from "../lib/workflows/engine";
import { isDestructive } from "../lib/workflows/types";
import { defaultInputValues } from "../lib/workflows/variables";

type Input = {
  /** The name of one of the user's FileKit workflows (see validate-workflow). */
  workflow: string;
  /** The folder whose files the workflow runs on. */
  folder: string;
  /** Only files whose name contains this text. */
  only?: string;
};

async function resolve(input: Input) {
  const workflows = await createWorkflowStore(raycastStorage).read();
  const w =
    workflows.find((x) => x.name.toLowerCase() === input.workflow.trim().toLowerCase()) ??
    workflows.find((x) => x.name.toLowerCase().includes(input.workflow.trim().toLowerCase()));
  if (!w) throw new FileKitError("not-supported", `No workflow called “${input.workflow}”`);
  if (w.steps.some(isDestructive))
    throw new FileKitError("not-supported", `“${w.name}” moves files to the Trash; run it from Run Workflow instead`);
  const folder = toolFolder(input.folder);
  const names = (await readdir(folder)).filter(
    (n) => !n.startsWith(".") && (!input.only || n.toLowerCase().includes(input.only.toLowerCase())),
  );
  return { w, folder, paths: names.map((n) => join(folder, n)) };
}

/** Asks before running: shows the workflow's steps and how many files it touches. */
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { w, folder, paths } = await resolve(input);
  return {
    message: `Run “${w.name}” on ${paths.length} items in ${folder}? Everything it does can be undone from FileKit History.`,
    info: [
      { name: "Steps", value: w.steps.map(describeStep).join(" → ") },
      { name: "Items", value: String(paths.length) },
    ],
  };
};

/** Runs one of the user's workflows on a folder's files, after they confirm. Workflows with Trash steps aren't run. */
export default async function tool(input: Input) {
  const { w, paths } = await resolve(input);
  if (paths.length === 0) return { status: "nothing to do", files: 0 };
  const { run, result } = await executeWorkflow(paths, w, defaultInputValues(w.inputs), getPrefs(), {
    quiet: true,
    trigger: "Run by Raycast AI",
  });
  return {
    status: run.status,
    files: paths.length,
    outputs: result.paths.slice(0, 30),
    notes: result.notes.slice(0, 10),
  };
}
