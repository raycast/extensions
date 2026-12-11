import { allRules } from "../lib/actions/workflow-flows";
import { raycastStorage } from "../lib/storage/kv";
import { checkWorkflow } from "../lib/workflows/check";
import { createWorkflowStore, describeStep } from "../lib/workflows/engine";

type Input = {
  /** The name of one of the user's FileKit workflows. Leave empty to list them all. */
  workflow?: string;
};

/** Lists the user's FileKit workflows with their steps, and checks one for problems. Changes nothing. */
export default async function tool(input: Input) {
  const workflows = await createWorkflowStore(raycastStorage).read();
  const pick = input.workflow?.trim().toLowerCase();
  const chosen = pick ? workflows.filter((w) => w.name.toLowerCase().includes(pick)) : workflows;
  const rules = await allRules();
  return Promise.all(
    chosen.slice(0, 20).map(async (w) => ({
      name: w.name,
      steps: w.steps.map(describeStep),
      asksFor: w.inputs.map((i) => i.label),
      issues: (await checkWorkflow(w, rules)).map((i) => `${i.level}: ${i.message}`),
    })),
  );
}
