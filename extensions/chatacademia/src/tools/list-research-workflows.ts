import { listResearchWorkflows } from "../lib/api";

/**
 * List ChatAcademia's guided research workflows (for example literature overview, hallucination checker, mock peer review, find grants) with their arguments. Free. Use it when the user wants a structured, multi-step research process, then call get-research-workflow.
 */
export default async function tool() {
  return listResearchWorkflows();
}
