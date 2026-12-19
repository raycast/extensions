import { getResearchWorkflow } from "../lib/api";

type Input = {
  /** Exact workflow name from list-research-workflows, e.g. "literature_overview". */
  name: string;
  /** The workflow's string arguments as an object, e.g. {"topic": "...", "question": "..."}. Include every required argument. */
  arguments: Record<string, string>;
};

/**
 * Get the step-by-step guidance of one ChatAcademia research workflow. Free and runs no research: follow the returned steps with the other ChatAcademia tools (search-papers, verify-citations, analysis tools).
 */
export default async function tool(input: Input) {
  return getResearchWorkflow(input.name, input.arguments ?? {});
}
