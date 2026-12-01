import { defaultModel } from "../lib/api";
import { analysisConfirmation, runAnalysis } from "../lib/tool-helpers";

type Input = {
  /** Optional ChatAcademia model tier: pro (default), fast or max. Uses the corresponding ChatAcademia model policy. Omit to use the model tier set in the extension preferences. */
  model?: "fast" | "pro" | "max";
  /** Research subject or domain, not an already formulated research question; 1–2,000 characters. */
  topic: string;
  /** The existing research question to refine, analyze or plan around; 1–2,000 characters. */
  question: string;
  /** Optional research context, constraints or preferences, at most 2,000 characters. Omit when unavailable. */
  context?: string;
};

export const confirmation = async (input: Input) => analysisConfirmation("generate_research_subquestions", input);

/**
 * Break a research question into supporting subquestions with rationale, feasibility and dependencies. Call it to decompose a question the user already has.
 */
export default async function tool(input: Input) {
  return runAnalysis("generate_research_subquestions", { ...input, model: input.model ?? defaultModel() });
}
